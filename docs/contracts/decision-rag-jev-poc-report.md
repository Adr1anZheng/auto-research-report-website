# DecisionRAG / Jev 工程 PoC 报告

日期：2026-12-01（UTC）。实网基准采集时间为 `2026-12-01T08:06:00Z`，脱敏基准记录的 SHA-256 为 `5e497d55c08fa7f15f7c14fbf8149c7e8552c14e26a6ac5d959203af5959cebd`。首次最小探针独立于该基准记录，结果见第 2 节；压测与问答评测见第 4–5 节。保留、删除及索引清理契约的离线复现命令见第 6 节。

## 1. 核心结论与上线建议（Executive Summary）

- **Step 1 直连可用**：OpenCode Go `jev-1.14`（`canonical_id: typesafe/jev-1.14.0`，`zdr=true`、`training=false`、`limited_regions=true`）经宿主机代理 `127.0.0.1:18080` 访问官方 SystemOne Endpoint，首次 `noul` / `choice` 均返回 **HTTP 200**；响应 `cf-ray` 后缀为 **NRT / Tokyo**，本次路径未触发 `limited_regions` 拦截。这里的“直连”指通过该代理直接调用官方服务；结果只证明本次出口路径可达。
- **Hybrid 指标最优**：在 27 道有答案题上，**DecisionRAG(jev-1.14) + SQLite FTS5** 达到 **Hit@1 = 92.59%（25/27）、R@5 = 100.00%（27/27）**；纯 FTS5 为 **88.89% / 96.30%**，纯树导航为 **77.78% / 85.19%**。这是本样本上的指标优势，未进行统计显著性检验。
- **无答案误检减少**：3 道无答案题的评测误检率从纯 FTS5 的 **100%（3/3）降至 Hybrid 的 0%（0/3）**，Hybrid 首位二元分数为 **0.07–0.33**。引擎仍各返回 5 个候选；该指标表示评测记录的 `no_answer_fp`，不能解释为返回空集或已经实现生产拒答。
- **标价成本低**：Hybrid 30 题共 **78,254,442 nUSD**，精确换算为 **$0.078254442**；汇总保留六位小数为 **$0.078254**，约 **$0.0026/query**。逐题供应商 `list_cost` 累加为 `$0.07825442`，与整数估算在 **6 位有效数字**下均为 `$0.0782544`。这是标价估算口径，不等同于套餐额度覆盖后的新增扣款。
- **建议进入受控集成及 Phase 0 扩展评测**：按 RFC §1.7、§7.5，30 题仅验证联通性、协议、架构互补性和性能瓶颈，**不能替代 ≥200 题语义检索门禁**。本地可核对的升级条件见[存储与 Agent 契约 §5](storage-and-agent-contracts.md)：还包含 owner 隔离、Recall@10 改善及性能/规模条件；本次 R@5 不构成该门禁的替代证据。

Hybrid 在三报告混合语料、`max_concurrency=4` 下的查询 p50/p95 为 **3.22s / 5.20s**，超过 2s/5s 目标，分别约高 **61.0% / 4.0%**。采集说明指出 `aclgraph-v7` 的 `/papers` 单组含 **145 个叶节点、约 65K tokens**，大分支展开增加批次及串行导航等待。20K 分批与并发 8 的收益已分别在压测矩阵中验证；大组二级分桶是据此提出的下一步，现有 JSON 没有其独立 A/B 数据，也没有证明组合优化后 30 题已经达标。

模型版本边界（RFC §1.1）：论文使用 **`typesafe/jev-1.13`**，本 PoC 使用 **`typesafe/jev-1.14.0`**（请求别名 `jev-1.14`）。两者属于同一 TypeSafe Jev 系列，并使用兼容的 SystemOne 协议；这不表示权重相同或 benchmark 相同，不能把论文结果与本 PoC 指标作 1:1 等同。下文的实测数字仅属于记录中的 1.14.0 采样。

## 2. Step 1：实网只读探针、地区可达性、计费与冻结脱敏 Schema

官方 Endpoint 为 `https://opencode.ai/inference/go/systemone/v1/systemone`。首次最小探针仅发送最小决策输入，记录如下；`cf-ray` 是请求追踪元数据，不是凭据。

| 探针 | HTTP | 耗时 ms | cf-ray | input / output tokens | usage.cost | billing_source | list_cost USD | allowance USD | 整数估算 nUSD |
| --- | ---: | ---: | --- | ---: | --- | --- | ---: | ---: | ---: |
| noul | 200 | 477.6 | a6301faa0cfe184d-NRT | 389 / 42 | 0 | go-plus | 0.00001634 | 0.00009803 | 16,338 |
| choice | 200 | 479.8 | a6301fad0ebf184d-NRT | 421 / 43 | 0 | go-plus | 0.00001768 | 0.00010609 | 17,682 |

当前模型注册表使用 **42 nUSD/input token、0 nUSD/output token**：`389 × 42 = 16,338`，`421 × 42 = 17,682`。保留输出 token 统计，但不将其误计为 Jev 输出费用；供应商金额存在显示舍入。

`cold_vs_warm` 的冷/热样本和百分位完整记录如下。冷样本只有 2 个，热样本只有 5 个，不能据此推断长期连接分布。

| 测量 | 样本耗时 ms | p50 ms | p95 ms |
| --- | --- | ---: | ---: |
| 冷连接 noul | 1,206.63；1,148.28 | 1,177.46 | 未记录 |
| 热复用 noul | 1,209.08；440.00；481.97；451.53；450.54 | 451.53 | 1,063.66 |
| 热复用 choice | 691.02 | 单样本 | 单样本 |

JSON 另保存两个脱敏样本：冷 `noul` 请求 `a630971388c31c12-NRT`，分数 `c1=0.9, c2=0.05`，input/output=`367/38`，估算 `15,414 nUSD`，`list_cost=0.00001541`、`allowance=0.00009248`、供应商 cost=`0`；热 `choice` 请求 `a63097311b68a0ff-NRT`，选择 `c1`，`confidence=1`、概率 `c1=1, c2=0`，input/output=`394/37`，估算 `16,548 nUSD`，`list_cost=0.00001655`、`allowance=0.00009929`、供应商 cost=`0`。这些请求不是上表的首次最小探针。

以下为按客户端解析契约整理的脱敏响应 Schema。`noul` 与 `choice` 共用 `usage`，题目 ID 和选项 ID 由请求定义；没有保留请求正文、Authorization Header 或密钥。

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "oneOf": [{"$ref": "#/$defs/noul"}, {"$ref": "#/$defs/choice"}],
  "$defs": {
    "probability": {"type": "number", "minimum": 0, "maximum": 1},
    "money": {"type": ["number", "null"], "minimum": 0},
    "usage": {
      "type": "object",
      "required": ["input_tokens", "output_tokens"],
      "properties": {
        "input_tokens": {"type": "integer", "minimum": 0},
        "output_tokens": {"type": "integer", "minimum": 0},
        "cost": {"$ref": "#/$defs/money"},
        "opencode": {
          "type": "object",
          "properties": {
            "billing_source": {"type": "string"},
            "list_cost": {"$ref": "#/$defs/money"},
            "allowance": {"$ref": "#/$defs/money"},
            "tokens": {
              "type": "object",
              "properties": {
                "input": {"type": "integer", "minimum": 0},
                "output": {"type": "integer", "minimum": 0},
                "reasoning": {"type": "integer", "minimum": 0},
                "cache_read": {"type": "integer", "minimum": 0},
                "cache_write_5m": {"type": "integer", "minimum": 0},
                "cache_write_1h": {"type": "integer", "minimum": 0}
              }
            }
          }
        }
      }
    },
    "noul": {
      "type": "object",
      "required": ["model", "answers", "usage"],
      "properties": {
        "model": {"const": "jev-1.14"},
        "usage": {"$ref": "#/$defs/usage"},
        "answers": {
          "type": "object", "minProperties": 1,
          "additionalProperties": {
            "type": "object", "required": ["type", "noul"],
            "properties": {
              "type": {"const": "noul"},
              "noul": {"$ref": "#/$defs/probability"}
            }
          }
        }
      }
    },
    "choice": {
      "type": "object",
      "required": ["model", "answers", "usage"],
      "properties": {
        "model": {"const": "jev-1.14"},
        "usage": {"$ref": "#/$defs/usage"},
        "answers": {
          "type": "object", "minProperties": 1, "maxProperties": 1,
          "additionalProperties": {
            "type": "object",
            "required": ["type", "choice", "confidence", "probabilities"],
            "properties": {
              "type": {"const": "choice"},
              "choice": {"type": "string"},
              "confidence": {"$ref": "#/$defs/probability"},
              "probabilities": {
                "type": "object", "minProperties": 2,
                "additionalProperties": {"$ref": "#/$defs/probability"}
              }
            }
          }
        }
      }
    }
  }
}
```

**概率及 `confidence` 的 JSON 数字可能解码为整数 `0` / `1`，decoder 必须接受 `int|float`，且拒绝 `bool` / `NaN` / `Inf`**。JSON Schema 的 `number` 包含整数，标准 JSON 不允许非有限数；Python 解析仍需主动拒绝非标准常量及布尔值。现有 decoder 还拒绝重复对象键，核对 `model`、答案 ID 集合、choice 选项集合及被选项，并检查概率和与 1 的偏差不超过 `0.05`；这些跨请求约束不能只靠上面的 Schema 完成。token 计数要求实际 Python `int`，不接受布尔值或浮点计数。

密钥合规声明：探针采集约束为 `OPENCODE_GO_API_KEY` **仅在探针进程内存中短暂读取，零打印、零回显、零落盘、零入仓**。第 6 节的离线复验不读取该变量，也不重放实网请求；本报告只引用脱敏结果，不将这一声明扩展为对供应商内部行为的独立审计。

## 3. Step 2：工程实现与严格 ZDR 安全护栏

`server/src/research_workbench/retrieval/` 的四个模块职责如下。

| 模块 | 职责与不变量 |
| --- | --- |
| `systemone_client.py` | 同步/异步 SystemOne 客户端、模型注册、协议验证及整数 nUSD 估算。Endpoint 必须精确匹配 HTTPS 白名单，拒绝用户信息、query、fragment，`follow_redirects=False`、`trust_env=False`，代理须显式配置，避免可配置 URL/重定向引入 SSRF。默认 `strict_zdr=True`，非 ZDR 模型在发送前被阻断。 |
| `tree_builder.py` | 无网络、确定性的 L0–L3 树及原文定位：空间→文档/笔记集合→章节/主题→叶节点；保留 JSON Pointer、分块偏移及来源 ID。分支仅保留结构标题；出站路由摘要动态取当前允许的后代，零有效叶的分支不参与导航，避免过期或删除内容经标题/摘要旁路泄漏。笔记正文的节点类型为 `highlight_note`；报告引文和用户评论分别使用 `source_excerpt`、`user_note` 保留类别。 |
| `decision_rag.py` | 树导航、候选分批、受限并发、独立 FTS5 通道、候选合并及 choice 重排；`ConversationalNotepad` 保存近期页面定位。每批出站和返回结果均检查当前策略；`CircuitBreaker` 在地区/认证拒绝时立即熔断，决策失败降级至 SQLite FTS5。 |
| `__init__.py` | 显式导出上述类型和接口，提供统一调用入口。 |

`gpt-6-luna-decision`、`gemini-decision-1` 的注册 `zdr` 均为 `false`，默认严格模式禁止使用，**没有静默模型回退**。采集的显式 `gpt-6-luna-decision` 护栏检查返回 `zdr_policy_violation`；两种非 ZDR 模型的默认阻断由离线测试覆盖。

客户端区分 `delivery_state=not_sent / sent_unknown / completed`：连接/连接池阶段失败可判为未发送，写入/读取阶段失败保持投递未知，已收到响应则标记完成。传输层 `retries=0`，未知投递强制 `retryable=False` 且不自动重发，提供上层防重复计费所需的状态边界；三态本身不构成供应商 exactly-once 保证。应用请求日志只含模型、题数、耗时、HTTP 状态、错误码和安全请求 ID，异常不携带原始 request/response，**无正文、无密钥日志**。

`SourceAccessPolicy` 检查 source/study 授权、生命周期及 source/node/version 墓碑。按 RFC §5.7，笔记的非空字符串 `target_report_id` 还关联报告策略：`report:<id>` 或 `("report", id)` 墓碑以及报告 `deleted` / `blocked` 状态立即禁止该笔记的全部叶节点，包括用户评论；报告 `summary_only` 或 `readable_until` 到期只禁止 `source_excerpt`，保留用户评论。时间截止点本身即生效；调用方须传入相应截止时间，策略不自动计算“30 天”。FTS5 在施加结果数量限制前过滤权限，并检查祖先节点，避免被禁止结果挤掉合法命中。

笔记接受 `highlight_text/highlightText`、`note_markdown/noteMarkdown`，并归一化 `note_id/id`、`external_note_id/externalNoteId`、`source_app/sourceApp`、`study_id/studyId`、`project_id/projectId` 元数据。原生 `sqlite3.Row` 在生成快照哈希前转成字典，保证重复查询的节点 ID 稳定；SQLite 的 JSON 文本 `target` 也会解码。`report_id/reportId`、`section_id/sectionId` 及 `target` 中的定位字段继续保留，原字段 JSON Pointer 不被改写。空白正文不生成叶节点；报告关联笔记的 `highlight`、`quote`、`highlight_text`、`highlightText` 为 `source_excerpt`，`note_markdown`、`noteMarkdown`、`comment`、`note`、`text`、`body`、`content`、`summary` 为 `user_note`。无报告目标的外部或独立笔记全部使用 `user_note`。嵌套正文的保留标签不能覆盖字段分类。笔记仍属于独立的 `notes:...` 来源，但同时受目标报告的删除与摘录到期策略约束；显式 `study_id` 与任意声明冲突时拒绝构建，省略参数时保留各笔记自身 study。所有定位别名忽略 `None`，非空冲突、畸形 ID 或 target 均失败关闭；摘录还要求目标报告在授权 source 集合内。报告 JSON 内的保留标签不可信，全部报告内容强制为 `source_excerpt`。节点及树 metadata 递归冻结为只读映射/元组，索引 JSON 边界才转回普通容器。输入上限为 64 层、20,000 节点、16 MiB，并拒绝孤立 Unicode surrogate。

`LocalFTS5Index` 初始化显式设置并读回验证 `PRAGMA secure_delete = ON`；`remove_source` 在同一事务内删除 `retrieval_nodes` 行并执行 `INSERT INTO retrieval_fts(retrieval_fts) VALUES('rebuild')`，清除 `retrieval_fts_data` 影子块中的删除词条。SQLite **3.42.0** 回归验证同时检查影子块、FTS5 `integrity-check`、与外部内容表的一致性，以及关闭后重新打开索引的结果，并检查整个 `serialize()` SQLite 镜像不再包含删除的敏感文本字节；保留来源仍可检索。

HTTP 请求显式发送 `Accept-Encoding: identity`；非空且非 identity 的 Content-Encoding 在读取前拒绝。同步/异步都只消费 raw wire 流，先核对大小再扩展缓冲区。httpx/httpcore 的发射日志与未来子 logger 在任何 handler 之前被替换为无内容事件，DEBUG 不能输出原始头或正文。`total_timeout` 限制整个请求等待；异步使用任务 deadline，同步使用有界等待并通知工作线程停止，其阻塞 I/O 的资源清理由受限 I/O timeout 和下一次 raw read 完成。同步 `threading.Event` 与异步 `asyncio.Event` 均支持取消。熔断器的并发调用使用 `acquire()` generation token，旧代成功、失败、取消不能改变新探针；`allow_request()` 兼容接口按 task/thread 保存 generation；跨 task/thread 完成请求时必须显式传递 `acquire()` token。

## 4. Step 3A：真实 report.json 压测矩阵

### 4.1 语料规模

下表直接转录 `corpus_stats`；tokens 为树构建器估算值，不是供应商 tokenizer 的精确计数。公开语料的来源路径/标识补全如下；历史 JSON 只保存了别名及统计，未保存冻结正文与输入文件摘要。路径定位不等于内容摘要校验，也不能用当前文件的重新构建结果替换历史实测数字。

| 语料别名 | 公开来源路径 / 导出标识 |
| --- | --- |
| aclgraph-v7 | `v7-export-016d7eb3-ysy_fp_q/report.json`（独立公开导出标识，未作为输入快照提交到本工作树） |
| topic-aclgraph | `public/word-reports/topic-reports/aclgraph/6dd5554a521e6faeb3477353dd6258a54089733402109dec9c3555eb67ba1d66/report.json` |
| daily-2026-11-26 | `public/word-reports/2026-11-26/c26613d67c825470d65ba07a533739ccf5e75ba3d347a43a05eb715d854b5605/report.json` |

`src/pages/aclgraph-dynamic-report.json` 是第 6 节离线保留契约的独立输入，不能代替 `v7-export-016d7eb3-ysy_fp_q/report.json` 来声称重放了相同的 30 题基准。

| 语料别名 | bytes | L1 | L2 | L3 leaves | leaf tokens | unresolved source IDs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| aclgraph-v7 | 585,295 | 1 | 14 | 242 | 104,391 | 8 |
| topic-aclgraph | 51,828 | 1 | 17 | 86 | 12,829 | 3 |
| daily-2026-11-26 | 65,384 | 1 | 12 | 132 | 8,435 | 0 |
| 合并树 | — | 3 | 43 | 460 | 125,655 | 未单列 |

合并后共 **507 个节点**，包括 1 个 L0。未解析来源 ID 是现有数据限制，不能把源引用完整性视为已通过验收。

### 4.2 候选数 × 目标批大小：全部 6 组

批大小 `10K/20K` 是估算 token 目标，不是候选数量或供应商实际 input tokens。每格为一次测量；请求 p50/p95 是该格内部请求的统计。

| 候选数 | target tokens | batches / requests | wall ms | 请求 p50 / p95 ms | input / output tokens | cost nUSD | provider list_cost USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 10,000 | 1 / 1 | 536.23 | 535.76 / 535.76 | 1,749 / 194 | 73,458 | 0.00007346 |
| 10 | 20,000 | 1 / 1 | 476.28 | 475.85 / 475.85 | 1,749 / 194 | 73,458 | 0.00007346 |
| 25 | 10,000 | 1 / 1 | 562.46 | 561.85 / 561.85 | 4,425 / 479 | 185,850 | 0.00018585 |
| 25 | 20,000 | 1 / 1 | 595.09 | 594.48 / 594.48 | 4,425 / 479 | 185,850 | 0.00018585 |
| 50 | 10,000 | 4 / 4 | 1,169.25 | 1,036.63 / 1,151.03 | 14,772 / 966 | 620,424 | 0.00062042 |
| 50 | 20,000 | 2 / 2 | 630.83 | 623.18 / 628.16 | 14,148 / 958 | 594,216 | 0.00059422 |

50 候选下，20K 将请求从 4 次减为 2 次，wall time **1,169.25 → 630.83 ms，即 1.85× 加速**，input tokens **14,772 → 14,148，减少 4.2%**，整数估算费用同比降低。减少分批产生的重复封装/共享上下文是合理工程解释，但 JSON 没有逐批正文，不能精确拆分各项开销。10/25 候选仍各只有一批，25 候选的 20K 样本反而稍慢；不能宣称增大批次总会加速。

### 4.3 并发 1/2/4/8：全部 4 组

每档运行 3 个查询；下表 p50/p95 为查询耗时，和上一节的单请求耗时不同。

| max_concurrency | 查询数 | p50 / p95 ms | samples ms | 总请求数 | 平均请求数/query | degraded_count |
| ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 1 | 3 | 13,202.07 / 14,393.02 | 13,134.96；14,525.35；13,202.07 | 54 | 18.00 | 0 |
| 2 | 3 | 8,993.05 / 9,162.90 | 8,993.05；8,866.63；9,181.77 | 56 | 18.67 | 0 |
| 4 | 3 | 6,677.72 / 6,764.93 | 6,774.62；6,317.45；6,677.72 | 55 | 18.33 | 0 |
| 8 | 3 | 5,485.13 / 5,638.78 | 5,485.13；5,112.88；5,655.85 | 55 | 18.33 | 0 |

| max_concurrency | 总 input tokens | 总 output tokens | 总 cost nUSD | 平均 cost USD/query | 总 provider list_cost USD |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 555,419 | 57,874 | 23,327,598 | 0.007776 | 0.02332757 |
| 2 | 559,632 | 57,877 | 23,504,544 | 0.007835 | 0.02350457 |
| 4 | 559,142 | 57,873 | 23,483,964 | 0.007828 | 0.02348397 |
| 8 | 559,143 | 57,873 | 23,484,006 | 0.007828 | 0.02348403 |

并发 1→8 的 p50 **13,202.07 → 5,485.13 ms，提升 2.41×**；四档均 **0 降级**。采集结论为 **0 限流 / 0 降级**，其中 JSON 可直接核实 `degraded_count=0`，没有独立的 HTTP 429 计数字段。每档只有 3 次查询，且请求数量略有变化，尚不能外推长期限流上限。并发 8 的压力查询 p50/p95 仍高于 2s/5s，不应与下一节 30 题的整体分布混为一谈。

## 5. Step 3B：30 题科研问答三臂对照与误差分析

### 5.1 指标定义与总体结果

27 题有答案，3 题无答案。沿用采集记录：Hit@1 由 `hit1` 计算；R@5 由 `hit5` 计算，表示有答案题在前五中命中标注证据的比例，不能等同于召回全部所需证据。跨报告完整性另看 `multi_report_both_hit`。JSON 未保存题面、gold 清单、完整 top-5 或完整导航 trace，本报告复核的是记录内的一致性，不能独立重新评判 gold 或证明每次剪枝的因果。

| 指标 | Pure SQLite FTS5 | Pure DecisionRAG Tree | Hybrid DecisionRAG + FTS5 |
| --- | ---: | ---: | ---: |
| 查询数 / 有答案题 | 30 / 27 | 30 / 27 | 30 / 27 |
| Hit@1 | 88.89%（24/27） | 77.78%（21/27） | **92.59%（25/27）** |
| R@5 | 96.30%（26/27） | 85.19%（23/27） | **100.00%（27/27）** |
| 同义改写 Hit@1 / R@5 | 6/6 / 6/6 | 4/6 / 4/6 | 6/6 / 6/6 |
| 多轮追问 Hit@1 / R@5 | 2/2 / 2/2 | 2/2 / 2/2 | 2/2 / 2/2 |
| 误导前提 Hit@1 / R@5 | 3/3 / 3/3 | 2/3 / 2/3 | 3/3 / 3/3 |
| 双报告均命中 | 3/4 | 2/4 | 3/4 |
| 无答案误检率 | 100%（3/3） | 0%（0/3） | **0%（0/3）** |
| 查询 p50 / p95 ms | 11.75 / 13.77 | 3,278.41 / 6,529.72 | 3,220.93 / 5,199.91 |
| 总外部请求数 | 0 | 241 | 244 |
| 总 input / output tokens | 0 / 0 | 1,867,753 / 283,190 | 1,863,201 / 297,461 |
| 总 cost nUSD | 0 | 78,445,626 | 78,254,442 |
| 总估算 USD（汇总值） | 0 | 0.078446 | 0.078254 |
| 总 provider list_cost USD（汇总值） | 0 | 0.078446 | 0.078254 |
| 记录 degraded_count | 30 | 0 | 0 |

FTS5 臂是有意不配置模型客户端的基线，30 次均为 `fts5_fallback / missing_client`；其 `degraded_count=30` 不表示发生了 30 次服务故障。此处成本只覆盖相应 30 题，不包含首次探针、分批矩阵或并发矩阵。Hybrid 逐题 `list_cost` 和整数估算相差 **22 nUSD**，与供应商逐次金额舍入相符；纯树两者在 6 位有效数字下也一致。

### 5.2 八个细分类别

完整脱敏 taxonomy 共 **30 题、8 类**：`exact_term` 6 题（原术语精确检索）、`synonym_paraphrase` 6 题（同义改写）、`cross_section` 4 题（跨章节证据）、`multi_report` 4 题（跨报告联合证据）、`multi_turn_t1` 2 题（多轮起始问题）、`multi_turn_followup` 2 题（依赖前轮的追问）、`false_lead` 3 题（误导前提）、`no_answer` 3 题（语料中无答案）。前七类合计 27 道有答案题；原始题面和 gold 未随脱敏记录保存，不能据此编造题面或声称已重放原始查询。

有答案行使用 **Hit@1 命中数 / R@5 命中数**，各分母均为该行题数；无答案行单独列误检数。

| 类别 | 题数 | Pure FTS5 | Pure Tree | Hybrid |
| --- | ---: | --- | --- | --- |
| exact_term | 6 | 6/6；6/6 | 4/6；5/6 | 6/6；6/6 |
| synonym_paraphrase | 6 | 6/6；6/6 | 4/6；4/6 | 6/6；6/6 |
| cross_section | 4 | 3/4；4/4 | 4/4；4/4 | 4/4；4/4 |
| multi_report | 4 | 3/4；3/4 | 4/4；4/4 | 3/4；4/4 |
| multi_turn_t1 | 2 | 1/2；2/2 | 1/2；2/2 | 1/2；2/2 |
| multi_turn_followup | 2 | 2/2；2/2 | 2/2；2/2 | 2/2；2/2 |
| false_lead | 3 | 3/3；3/3 | 2/3；2/3 | 3/3；3/3 |
| no_answer | 3 | FP 3/3 | FP 0/3 | FP 0/3 |

### 5.3 全部指标差异与失败用例

表中有答案题为 `Hit@1/R@5` 的布尔结果（`1` 命中，`0` 未命中）；无答案题为 FP 标记。其余 18 题三臂均为 `1/1`。Q20 的 Hit@1/R@5 相同，但双报告覆盖存在差异，因此一并列出。

| 题号 | 类别 | FTS5 | Tree | Hybrid | 记录支持的差异 |
| --- | --- | --- | --- | --- | --- |
| Q02 | exact_term | 1/1 | 0/0 | 1/1 | Hybrid 首位来自 FTS5 独有候选；恢复到日报 `/sections/8/blocks/2/paragraphs/1`，binary/choice=`0.95/0.92`。 |
| Q06 | exact_term | 1/1 | 0/1 | 1/1 | Tree 已在 top-5 命中，首位排序错误；Hybrid 的 FTS5 独有首位为 `aclgraph-v7:/prProgress/10`，`0.96/1.00`。 |
| Q07 | synonym_paraphrase | 1/1 | 0/0 | 1/1 | Hybrid 的 FTS5 独有首位为 `aclgraph-v7:/taxonomy/2`，`0.92/0.46`；恢复树臂漏召回。 |
| Q12 | synonym_paraphrase | 1/1 | 0/0 | 1/1 | Hybrid 的 FTS5 独有首位为 `aclgraph-v7:/papers/5`，`0.96/0.98`；恢复树臂漏召回。 |
| Q16 | cross_section | 0/1 | 1/1 | 1/1 | FTS5 首位为 `topic-aclgraph:/sections/3/paragraphs/3`；Hybrid 将词法候选 `/evidenceDetails/5` 排首，`0.88/0.78`。 |
| Q17 | multi_report | 0/0 | 1/1 | 0/1 | Hybrid 恢复 FTS5 的 top-5 漏召回，但把非 gold 的 `topic-aclgraph:/abstract` 排首，`0.79/0.72`；三臂双报告覆盖均失败。 |
| Q20 | multi_report | 1/1 | 1/1 | 1/1 | 双报告均命中：FTS5=true、Tree=false、Hybrid=true；Hybrid 首位来自 FTS5 独有的日报 `/sections/6/blocks/2/paragraphs/1`。 |
| Q21 | multi_turn_t1 | 0/1 | 0/1 | 0/1 | Tree/Hybrid 都把 `aclgraph-v7:/pullRequests/11` 排首；Hybrid 为 `0.91/0.55`，相关证据仍在 top-5。 |
| Q25 | no_answer | FP=1 | FP=0 | FP=0 | Hybrid 首位 binary=`0.08`，choice 未触发。 |
| Q26 | no_answer | FP=1 | FP=0 | FP=0 | Hybrid 首位 binary=`0.33`，choice 未触发。 |
| Q27 | no_answer | FP=1 | FP=0 | FP=0 | Hybrid 首位 binary=`0.07`，choice 未触发。 |
| Q30 | false_lead | 1/1 | 0/0 | 1/1 | Tree 首位 `aclgraph-v7:/pullRequests/10` 为 `0.75/0.78`，仍未命中；Hybrid 首位为日报 `/sections/7/blocks/0/parts`，`0.66/0.84`，候选来源同时含 navigation/FTS5。 |

**双向互补的精确口径**：候选并集使 Q02/Q06/Q07/Q12/Q30 这 **5 道纯树首位失败题**全部恢复，其中 **4 道是 R@5 漏召回，Q06 是排序失败**，不能把五道全部称为已证明的“剪枝漏召回”。Q02/Q06/Q07/Q12 的 Hybrid 首位来源均仅为 FTS5，Q30 来自两路；缺少完整 trace，不能进一步对 Q30 做单通道因果归因。反向上，Jev 在 Q16 改善纯词法排序，在 Q17 补齐纯词法的 top-5 语义召回；并用低相关分数区分 Q25–Q27，消除本次评测的无答案误检。

**仍存的 Hit@1 失败**：Q17 是 Hybrid 相对纯树的排序回退：纯树首位为具体分类 `/taxonomy/2`，Hybrid 首位变成总体摘要 `/abstract`，说明高相关概述可能压过被标注的具体证据；这是基于源节点位置的解释，不能在缺少题面/gold 的情况下断言模型具体误解。Q21 是三臂共有的首位失败，Tree 和 Hybrid 选择同一 PR 节点，且高分仍未对应 gold；`hit5=true` 说明它属于排序问题。两题都不能用 R@5=100% 掩盖。Q17 的双报告覆盖也未解决，Hybrid 跨报告完整性仍只有 3/4。

**无答案边界**：Q25–Q27 每题仍有 `hit_count=5`；纯树首位分数分别为 `0.10/0.37/0.06`，Hybrid 为 `0.08/0.33/0.07`。本次补全冻结的 `no_answer_fp` rubric：对有二元相关性分数的 DecisionRAG Tree / Hybrid 臂，返回候选满足 **`binary_score >= 0.5`** 即计为误检（边界 0.5 包含在内）；对未校准的纯 FTS5 臂，**any returned hit**（任意返回命中）即计为误检，不将 BM25 当作概率。没有命中时为 0；DecisionRAG 候选全部低于 0.5 时也为 0，即使仍返回五条。该规则仅用于无答案评测，不是引擎的生产拒答门槛，也不构成模型概率校准的验证。历史记录未保存完整 top-5，无法仅由现存首位分数独立重算每个候选的判定；原始 `no_answer_fp` 实测值保持原样。

### 5.4 安全访问、30 天冷归档、删除与严格 ZDR 降级

| 检查 | 原始实测/模拟结果 | 离线契约验证与解释 |
| --- | --- | --- |
| 未授权 study | `unauthorized_study_hits=0` | 权限过滤未返回命中。 |
| 删除墓碑 | `deleted_tombstone_report_hits=0` | 报告、关联笔记的 `highlight_text` 及 `note_markdown` 均为 **0 命中**；旧树、索引和已预热的 notepad 不得绕过删除策略。 |
| 30 天到期报告及笔记摘录 | `expired_30d_excerpt_hits=0` | 离线复验为 **0**：报告段落和关联笔记的 `highlight_text` 均隐藏。 |
| 报告关联笔记的用户评论 | 原始 `expired_30d_user_note_hits=0` | 原始蛇形正文未建 L3；离线复验为 **1**，仅保留 `note_markdown`，不是重新采集的实网指标。 |
| 严格 ZDR 显式选用非 ZDR 模型 | `blocked_gpt_6_luna_decision=true`，`zdr_policy_violation` | 发送前阻断；非 ZDR 模型阻断另有离线契约测试。 |
| 模拟首次 `403 limited_regions` | `fts5_fallback`，`degraded=true`，`region_restricted`，5 hits | 地区拒绝立即降级本地 FTS5，并打开熔断。 |
| 模拟第二次请求 | `fts5_fallback`，`circuit_open` | 模型调用列表只有一次 `jev-1.14`，`non_zdr_called=false`；没有静默切到非 ZDR 模型。 |

后两项是模拟地区拒绝，和 Step 1 实际 HTTP 200 的成功探针不同。到期验证证明检索策略不再暴露摘录，不证明物理冷归档搬迁或存储清理任务已运行；FTS5 影子块清理由独立的 `remove_source` 回归测试验证。

5c 的独立 Python 复验使用仓库内的 `src/pages/aclgraph-dynamic-report.json`，合并一条同时包含 `highlight_text`（`source_excerpt`）和 `note_markdown`（`user_note`）的报告关联笔记，显式赋予相同 study。以 `2026-10-31 + 30 天 = 2026-11-30` 为报告截止点，固定时钟为 `2026-12-01T08:06:00Z`，同时设置 `lifecycle={"report:retention-report": "summary_only"}` 和过去的 `readable_until`。内存 `LocalFTS5Index` 查询 `ACLGraph` 在无策略时得到 **16 条 source_excerpt（15 条报告内容 + 1 条笔记引文）+ 1 条 user_note**，施加到期策略后为 **0 条 source_excerpt + 1 条 user_note**，仅 `note_markdown` 保留，报告、sectionId、anchor 定位元数据不变。单独施加报告删除墓碑、移除到期限制后，两类命中均为 **0**。该输入验证保留与删除语义，不代表基准采集时的 `aclgraph-v7` 压测快照。

## 6. 验证与复现命令

在 `/root/codex-workspaces/wt-p2a-jev` 根目录执行，使用 **Python 3.12.13 + SQLite 3.42.0**，Python 环境为 `/root/codex-workspaces/.venv-backend`。禁用 Python 字节码、pytest 缓存和 Ruff 缓存；不需要密钥或网络。

```bash
cd /root/codex-workspaces/wt-p2a-jev
export PYTHONDONTWRITEBYTECODE=1
export PYTEST_ADDOPTS='-p no:cacheprovider'
/root/codex-workspaces/.venv-backend/bin/python -c 'import sys, sqlite3; print(sys.version); print(sqlite3.sqlite_version)'
/root/codex-workspaces/.venv-backend/bin/pytest server/tests/test_decision_rag_and_systemone.py
RUFF_NO_CACHE=true /root/codex-workspaces/.venv-backend/bin/ruff check server/src/research_workbench/retrieval server/tests/test_decision_rag_and_systemone.py
RUFF_NO_CACHE=true /root/codex-workspaces/.venv-backend/bin/ruff format --check server/src/research_workbench/retrieval server/tests/test_decision_rag_and_systemone.py
```

验证结果（2026-12-01）：**pytest 862 passed，0 failed，0 warnings；Ruff check：All checks passed；Ruff format：5 files already formatted**，三个检查命令退出码均为 `0`。回归覆盖蛇形/驼峰字段、空白及双正文、SQLite 行与 JSON 定位元数据、全部笔记字段及嵌套保留标签、独立的到期时间和 `summary_only` 策略、两种检索路径下的报告删除与外部笔记保留，以及 FTS5 影子块清理和完整性检查。

#114 剩余五项审计修复新增 **113 个参数化用例**：报告关联笔记使用结构性标题，会话 memory 不继承消息标题、摘录元数据或来源引用，并保留自身报告删除关联；字符串 target JSON 在所有嵌套层拒绝重复键（包括 Unicode 转义同名键）；报告集合及 triage 不跨 study 合并正文；索引替换按全局唯一 source_key 清除全部旧后代并在同一事务重建 FTS5，验证 SQLite 序列化镜像无旧敏感字节；熔断按上游故障计数，包含不可重试的 sent_unknown 读超时，本地配置/ZDR 错误不打开或重置计数。上述均为离线回归，未修改实网基准数据。

复现步骤：先核对上述运行时版本，执行完整离线测试及两个 Ruff 检查；再用 `pytest server/tests/test_decision_rag_and_systemone.py -k 'h1 or h2 or h3 or h4 or h5 or h6 or m1 or m2 or m3 or m4 or m5 or m6 or m7 or m8 or m9'` 定位本次全部审计回归。测试仅使用合成凭据、MockTransport 或真实 httpcore 加内存 NetworkBackend，socket/DNS 守卫禁止实网。最后执行 `git diff --name-only`，结果必须仅包含四个 retrieval 模块、本测试文件及本报告。

原始 30 题实网评测的重放需要三份冻结语料、原题面/gold、同一模型与配置及授权网络环境；当前脱敏材料不足以独立重新计算全部历史指标。因此本次只复现离线协议/安全契约，不重跑付费请求，不修改上面的任何已核验经验指标。未来重新采样应使用第 4.1 节路径标识，记录文件摘要，按第 5.2 节 taxonomy 配题，并按第 5.3 节阈值分臂计算误检。

以下命令独立复现 5c 的报告到期与主动删除契约，SQLite 仅使用内存：

```bash
PYTHONPATH=server/src /root/codex-workspaces/.venv-backend/bin/python -B - <<'PY'
import json
from collections import Counter
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path
from research_workbench.retrieval.tree_builder import (
    build_notes_tree, build_report_tree, merge_trees,
)
from research_workbench.retrieval.decision_rag import LocalFTS5Index, SourceAccessPolicy

report = build_report_tree(
    json.loads(Path("src/pages/aclgraph-dynamic-report.json").read_text()),
    report_id="retention-report", study_id="poc-retention",
)
notes = build_notes_tree([{
    "note_id": "poc-note", "external_note_id": "external-poc-note",
    "source_app": "reader", "study_id": "poc-retention",
    "report_id": "retention-report", "highlight_text": "ACLGraph report quotation",
    "note_markdown": "ACLGraph retained user commentary", "tags": [],
    "target": {"sectionId": "papers", "anchor": "/papers/0"},
}], study_id="poc-retention", collection_id="poc-notes")
tree = merge_trees([report, notes], space_id="poc", space_title="PoC retention")
highlight, markdown = notes.at_level(3)
assert highlight.retention_class == "source_excerpt"
assert markdown.retention_class == "user_note"
cutoff = datetime(2026, 10, 31, tzinfo=timezone.utc) + timedelta(days=30)
policy = SourceAccessPolicy(
    lifecycle={"report:retention-report": "summary_only"},
    readable_until={"report:retention-report": cutoff},
    authorized_study_ids=frozenset({"poc-retention"}),
    clock=lambda: datetime(2026, 12, 1, 8, 6, tzinfo=timezone.utc).timestamp(),
)
deleted_policy = replace(
    policy, lifecycle={}, readable_until={},
    tombstones=frozenset({"report:retention-report"}),
)
with LocalFTS5Index() as index:
    index.index_tree(tree)
    before = Counter(tree.by_id[c.node_id].retention_class
                     for c in index.search("ACLGraph", limit=1000))
    hits = [tree.by_id[c.node_id]
            for c in index.search("ACLGraph", policy=policy, limit=1000)]
    counts = Counter(node.retention_class for node in hits)
    assert before["source_excerpt"] == 16 and before["user_note"] == 1
    assert counts["source_excerpt"] == 0 and counts["user_note"] == 1
    assert hits == [markdown]
    assert hits[0].metadata["target_report_id"] == "retention-report"
    assert hits[0].metadata["target_section_id"] == "papers"
    assert hits[0].metadata["target_anchor"] == "/papers/0"
    deleted_hits = [tree.by_id[c.node_id]
                    for c in index.search("ACLGraph", policy=deleted_policy, limit=1000)]
    deleted_counts = Counter(node.retention_class for node in deleted_hits)
    assert deleted_hits == []
    print(json.dumps({"expired_30d_excerpt_hits": counts["source_excerpt"],
                      "expired_30d_user_note_hits": counts["user_note"],
                      "deleted_tombstone_excerpt_hits": deleted_counts["source_excerpt"],
                      "deleted_tombstone_user_note_hits": deleted_counts["user_note"]}))
PY
```

预期且已验证输出为 `{"expired_30d_excerpt_hits": 0, "expired_30d_user_note_hits": 1, "deleted_tombstone_excerpt_hits": 0, "deleted_tombstone_user_note_hits": 0}`。原始基准的笔记命中 `0` 保持为历史记录，离线契约结果另列为 `note_markdown` 命中 `1`。
