# Phase 0：唯一基线与收敛契约 / Baseline & Convergence

冻结日期：2026-11-30。本文、[域名/权限/隐私](domain-auth-rbac-privacy.md)、
[存储/Agent](storage-and-agent-contracts.md) 是 Phase 1、Phase 2 各轨的共同接口。
“必须 / MUST”“禁止 / MUST NOT”均为验收约束；未来接口不代表本阶段已实现。
变更边界必须先更新契约并评审，再修改实现，不能用另一条实现路线覆盖基线。

## 1. 唯一演进基线（冻结）

**Track A 是唯一演进基线**：

- Website：`intellistream/auto-research-report-website`，
  [PR #88](https://github.com/intellistream/auto-research-report-website/pull/88)，`feat/v4-integration`。
- Internal Engine：本仓库的 `engine/src/research_execution`，在 `bc5b0ad8` 迁入。
  历史来源为已关闭、未合并的上游
  [PR #87](https://github.com/intellistream/auto-research-report/pull/87)
  历史提交 `16a8b5392eeb56e6de9755d2a72e7e3065be454c` 仅作迁移 provenance，不是安装或 checkout 基线。
- 固定且未修改的日报原研究程序：
  `intellistream/auto-research-report@0fdf0d94b6e70a2d672dd883ca0b0ee8c83a5936`；
  集成检查将其 checkout 到 `.test-producer`，执行包安装自本仓库 `./engine[dev]`。

Phase 1/2 在这两个分离服务上增量演进。PR 身份不等于已合并/已部署；
发布必须记录实际评审的网站/执行包 commit、固定日报程序 commit 和密封回执。

| 边界 | Website backend | Website-owned internal engine |
| --- | --- | --- |
| 持久化基线 | Archive Schema v3，19 张 SQLite 表；私有不可变文件 `artifact_root` | `executions.sqlite3`，2 张执行表 |
| 所有权 | 账号、OAuth、准入、RBAC、唯一研究账本、研究/报告归属、catalog、审计、保留/删除 | 固定 execution ID、执行状态/修订、原始产物、ACK/tombstone |
| HTTP | 同源 SPA、浏览器 API、显式管理员只读监督；未来 Agent SSE | 仅 loopback 的 Internal Execution Protocol v1；仅 Website 服务器持凭据调用 |
| 禁区 | 不运行本地模型或旧 ResearchWorker，不导入上游 IAM | 零浏览器认证、零浏览器 CORS、零公网/浏览器直连；不建立第二套账号/配额账本 |

Website 的 19 表是当前基线，未来 Agent 表/授权字段必须走独立的显式 schema 迁移；
不能偷改 Archive v3 的版本含义。引擎不获得浏览器 Cookie、OAuth secret 或用户授权判定权。
内部协议版本和执行摘要遵守 `server/INTERNAL_EXECUTION_V1.md`；
网站归档遵守 [Archive v3](../../server/ARCHIVE_STORAGE_V3.md)。

Website 与 Engine 独立安装、独立运行：集成检查分别使用 `.backend-venv`（`server[dev]`）
与 `.engine-venv`（`./.test-producer[api]` + `./engine[dev]`），分别执行 `pip check`，
并验证 `verify_producer()` 及包隔离。实际双 TCP 集成通过
`RESEARCH_ENGINE_PYTHON` 指向 `.engine-venv/bin/python`，不把执行包装入 Website 环境。
新创建的 execution request 按 `787afd43` 预留 5 分钟时钟偏差余量。

## 2. Track B 冻结为只读历史档案

远端服务器 `/root/work` 的 Track B 固定为历史归档，不再作为演进、合并或部署基线：

| 项目 | 冻结值 |
| --- | --- |
| 分支 | `codex/coder-runtime-20261128` |
| HEAD | `6b061d4c83e9803a77058117e4615b66628d2e22` |
| parent | `b79f1363d02b427370386a6d3c860b4a76df825b` |
| 状态 | read-only historical archive；不在此目录编辑、安装、运行迁移或重启服务 |

以下清单固定 Phase 0 已核实的 `b79f136` 内容及 `b79f136..6b061d4` 差异结论。
它是 Phase 1 移植授权范围，不是已完成移植的证明。禁止整提交/整目录 cherry-pick；
只可逐文件移植 allowlist，在 Track A 重新适配、测试及评审。

## 3. Track B Named Tunnel Cherry-Pick / Porting Manifest

### Allowlist：Phase 1 可移植目标

| 精确路径 | 来源与已核实 delta | Track A 适配约束 |
| --- | --- | --- |
| `scripts/run_research_tunnel.py` | 来自 `b79f136`；`6b061d4` 未改动 | Named Tunnel launcher/wrapper；仅连接固定配置隧道 |
| `scripts/publish_research_endpoint.py` | 基础来自 `b79f136`；`6b061d4` delta 增加可选 Ed25519 签名 v2 manifest：`signing_key`、`signing_key_id`、`ttl_seconds`、`generation`、`signature` | 只发布已审核的固定 Website HTTPS origin；Quick Tunnel `*.trycloudflare.com` fallback 必须关闭 |
| `deploy/research/supervisord.conf` | 来自 `b79f136`；`6b061d4` 未改动 | 改为 Track A Website + Engine 双进程；私有配置与独立状态目录 |
| `deploy/research/public-supervisord.conf` | 来自 `b79f136`；`6b061d4` 未改动 | Named Tunnel 仅路由到 Website loopback listener |
| `deploy/research/public-inner-supervisord.conf` | 来自 `b79f136`；`6b061d4` 未改动 | 永远不能将 Internal Engine listener 暴露给 tunnel |
| `scripts/start_public_research_service.sh` | 来自 `b79f136`；`6b061d4` 未改动 | 适配 Track A 入口、配置/版本回执、schema/pending marker、instance lock、loopback preflight |
| `tests/test_research_tunnel.py` | companion tests | 校验固定 Named Tunnel、进程退出/恢复和零 Quick Tunnel fallback |
| `tests/test_research_endpoint_publisher.py` | companion tests | 校验固定 origin、拒绝临时域名及失败时不发布未知入口 |
| `tests/test_public_research_network.py` | companion tests | 校验公网仅到 Website，Engine 无公网/浏览器路由 |
| `tests/test_research_v3_endpoint.py` 的 v2 manifest 用例（可选） | 仅在移植签名 v2 manifest 时允许挑选 | 只移植签名/有效期/代次用例；不连带引入 Track B IAM/storage |

签名 v2 manifest 是可选控制面能力，不是浏览器运行时发现机制。若采用，私钥仅在
publisher 私有配置中，公钥由可信配置固定；必须校验签名、key ID、TTL/过期、单调 generation
防重放及固定 origin，失败即关闭入口。`signing_key` 是私有签名输入，禁止写入公开 manifest。
无论采用 v1/v2，固定 Named Tunnel 模式都禁止 Quick Tunnel 地址回退。

### Denylist：严格禁止从 Track B / `6b061d4` 合入

| 禁止路径/行为 | 原因 |
| --- | --- |
| `src/sage_vllm_daily/topics/iam/*`、`src/sage_vllm_daily/topics/http/*`、Track B `topics/api.py` IAM routes | 将 IAM/浏览器 API 塞回上游单体，破坏 Website 认证边界 |
| `src/sage_vllm_daily/topics/persistence/*`，尤其 `schema_v3.sql`、`artifacts.py`、`migrations.py` | Track B SQLite v3 zlib 压缩 BLOB 重写，与 Website Archive Schema v3 无关且不兼容 |
| Track B `topics/storage.py`、`topics/job_process.py`、`topics/cancellation.py` | 单体存储/任务生命周期不能替换固定执行 ID、唯一账本与网站归属语义 |
| `tests/test_research_v3_iam.py`、`tests/test_research_v3_storage.py`、`tests/test_research_v3_admin_cli.py` | 单体测试不能成为 Track A 实现或迁移依据 |
| 任意 Quick Tunnel `*.trycloudflare.com` runtime discovery；浏览器直连 Engine | 禁止临时入口、跨域引擎代理和匿名旧路由回退 |

禁止把两个项目同名 “v3” 当成同一 schema，禁止自动导入/回滚至 Track B 压缩 BLOB 数据库。

## 4. CI/CD 收敛规则

- `.github/workflows/pages.yml`（Website）仅依赖 `backend → build → sync → deploy`。
  常规构建 `sync` 可跳过；`deploy` 只 needs `[build, sync]`。
  独立后端检查、wheel 回执/隔离安装、npm 脚本/前端测试和公开构建均为网站门禁。
- 私人工作台在干净 checkout、仓库外新目录打包，验证 `workbench-release.json`
  的 mode/api/base/sourceCommit 与 index 哈希；不覆盖公开 `dist/`。
  导入日报会修改 `public/word-reports`，因此日报发布跳过此干净源码打包检查，保留原发布/同步流程。
- `engine-integration.yml`（Engine Integration）是独立可选检查，不作为公开发布必需门禁。
  手动 dispatch 总是执行；同仓库 PR 按 `engine/**`、`server/**` 与该工作流路径过滤，
  且仅 `ENABLE_ENGINE_INTEGRATION == 'true'` 时执行；fork PR 跳过该集成 job。
  已触发执行时缺少凭据/权限必须明确失败，不能伪装成功或静默漏测。
- 上游日报验证/下载需要 `DAILY_REPORT_ARTIFACT_TOKEN` 的上游 `Actions: read`；
  `.test-producer` checkout 另需上游 `Contents: read`，不能混淆。缺少后者不阻塞 Website。
- 集成检查固定 checkout 日报程序 `0fdf0d94b6e70a2d672dd883ca0b0ee8c83a5936`，
  使用 `PRODUCER_SOURCE_TOKEN` 检查凭据；不接受可移动 ref 或已关闭 PR 的安装来源。
  必须运行本仓库 `engine/tests`、Engine Ruff 检查、原程序的 topic storage/API/query 测试，
  再以 `RESEARCH_ENGINE_PYTHON` 运行实际双 TCP 网站/引擎集成。
  成功的集成证据必须记录实际网站/执行包 commit 与固定日报程序 commit。
- Phase 1 每个移植 PR 必须列出 allowlist 文件来源/delta、Track A 适配与测试证据。
  域名、OAuth、生产迁移和实际部署是另行明确授权的操作，不由本契约或 CI 检查自动触发。
