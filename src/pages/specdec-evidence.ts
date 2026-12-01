// Canonical cards: a work cited under several problems shares one technical summary.
export type SpecDecEvidence = {
  kind: "paper" | "pr";
  title: string;
  href: string;
  summary: string;
  problem: string;
  method: string;
  outcome: string;
  locator: string;
  status?: "已合并" | "开放" | "已关闭未合并";
  id?: string;
  venue?: string;
  authors?: string[];
  readDepth?: string;
  checkedAt?: string;
  fullTitle?: string;
  repository?: string;
  number?: number;
  mergedAt?: string;
  sourceRevision?: string;
  review?: { result: string; conditions: string; limits: string };
  sourceReview?: { date: string; level: string };
  paperDetail?: { scenario: string; impact: string; designs: { title: string; mechanism: string }[]; engineering: string };
  platform?: { label: string; basis: string };
  evidenceRefs?: { section: string; sourceUrl: string; excerpt: string; kind: "原文摘录" | "原文数据摘要" | "已有解读摘要" | "原文摘要镜像" }[];
};

export const specDecEvidence = {
  "paper:SpecDec++": {
    "kind": "paper",
    "title": "SpecDec++",
    "href": "https://arxiv.org/abs/2405.19715v3",
    "summary": "自适应候选长度与提前停止。",
    "problem": "固定候选长度对易预测与难预测前缀付出相同的草稿计算，继续预测的边际收益可能低于新增前向成本。",
    "method": "把停止草稿生成建模为马尔可夫决策过程，利用候选质量预测决定继续还是交给目标验证。",
    "outcome": "Alpaca/HumanEval/GSM8K 的估计吞吐为18.88/20.61/20.95 tok/s，固定K基线17.62/18.55/19.14 tok/s；§5.2–5.3使用回归估计的 forward time 计算吞吐。阈值依赖成本假设和训练出的接受预测头，不直接涵盖批内共享预算。",
    "locator": "arXiv v3 · §§4.2–4.4、5.1–5.3、Table 1、Appendix D.2",
    "venue": "arXiv 2024",
    "readDepth": "论文机制与实验",
    "authors": [
      "Kaixuan Huang",
      "Xudong Guo",
      "Mengdi Wang"
    ],
    "fullTitle": "SpecDec++: Boosting Speculative Decoding via Adaptive Candidate Lengths",
    "review": {
      "result": "Alpaca/HumanEval/GSM8K：18.88/20.61/20.95 tok/s，对照17.62/18.55/19.14；相对固定K +7.2%/+11.1%/+9.5%。",
      "conditions": "Llama-2-chat 7B draft/70B target，BF16；固定K从2–14调优，动态阈值从0.1–0.9调优；§5.2–5.3使用回归估计 forward time 得到吞吐。",
      "limits": "阈值最优性依赖论文成本假设；需要训练、校准接受预测头，不涵盖批内共享预算。"
    },
    "evidenceRefs": [
      {
        "section": "§4.2–4.4",
        "sourceUrl": "https://arxiv.org/html/2405.19715v3",
        "excerpt": "将候选长度选择建模为 MDP；在论文成本假设下阈值策略最优，训练 conditional acceptance prediction head 实现动态停止。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5.1–5.3, Table 1",
        "sourceUrl": "https://arxiv.org/html/2405.19715v3",
        "excerpt": "Alpaca/HumanEval/GSM8K：固定 K 17.62/18.55/19.14 tok/s，SpecDec++ 18.88/20.61/20.95 tok/s；使用估计 forward cost 计算吞吐。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "单请求使用独立小模型进行逐步草稿生成。",
      "impact": "固定 K 无法同时减少被丢弃的草稿和目标调用。",
      "designs": [
        {
          "title": "接受预测头",
          "mechanism": "训练候选的条件接受概率估计"
        },
        {
          "title": "停止阈值",
          "mechanism": "累计拒绝概率越过阈值便转入验证。"
        }
      ],
      "engineering": "适用于可逐步停止的 AR 草稿；阈值需匹配草稿/目标成本，非批级预算方案。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法与实验章节"
    }
  },
  "paper:Expert Bytes / Best Draft Length": {
    "kind": "paper",
    "title": "Expert Bytes / Best Draft Length",
    "href": "https://arxiv.org/abs/2610.34440v1",
    "summary": "从专家权重字节与内核带宽解释 MoE 最优草稿长度。",
    "problem": "MoE 验证扩大 token 行数时可能访问更多不同专家；最优草稿长度不能只由接受率推导。",
    "method": "将激活专家的去重权重字节、每专家行数与 grouped kernel 有效带宽联系起来，分析草稿长度对权重复用和验证时间的影响。",
    "outcome": "作者在 llama.cpp Metal/CUDA 和 MLX-LM 中测量去重与逐槽专家 kernel：去重路径有效带宽比为0.32–0.75，通常需5–8行才有优势，也可能始终无收益。12种配置的交叉点有10种预测误差不超过1行；多数预测在测量后计算，不能据此保证在线预测精度。逻辑字节不等同 HBM 实测流量。",
    "locator": "arXiv v1 · Abstract、专家字节与带宽模型",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Yuzheng Lan"
    ],
    "fullTitle": "Speculative Decoding for Mixture-of-Experts Models: Expert Bytes, Kernel Bandwidth and the Best Draft Length",
    "review": {
      "result": "去重路径有效带宽比0.32–0.75，通常需5–8行才有优势，也可能始终无收益；12种配置中10种交叉点预测误差≤1行。",
      "conditions": "llama.cpp Metal/CUDA和MLX-LM，去重与逐槽专家kernel。",
      "limits": "多数预测在测量后计算；不保证在线预测精度；逻辑字节不等于实测HBM流量。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv v1 · Abstract、专家字节与带宽模型",
        "sourceUrl": "https://arxiv.org/abs/2610.34440v1",
        "excerpt": "作者在 llama.cpp Metal/CUDA 和 MLX-LM 中测量去重与逐槽专家 kernel：去重路径有效带宽比为0.32–0.75，通常需5–8行才有优势，也可能始终无收益。12种配置的交叉点有10种预测误差不超过1行；多数预测在测量后计算，不能据此保证在线预测精度。逻辑字节不等同 HBM 实测流量。",
        "kind": "已有解读摘要"
      },
      {
        "section": "§2 · Effective bandwidth, Eq.(4), Table 1",
        "excerpt": "定义去重字节比例 u 与有效带宽比 r；仅在 u<r 时去重内核的字节传输项更小。n=2 时 r=0.37–0.75，n=8 时0.32–0.59。",
        "sourceUrl": "https://arxiv.org/abs/2610.34440",
        "kind": "原文数据摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "10/12配置的交叉点误差≤1个pass size（事后拟合）；DeepSeek-V2-Lite CUDA前置标定在22个接受率下预测最佳长度误差≤1。",
        "sourceUrl": "https://arxiv.org/abs/2610.34440",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "稀疏 MoE 的小批验证及 grouped expert kernel。",
      "impact": "额外验证行扩大专家权重访问集合，字节与带宽共同决定验证时间。",
      "designs": [
        {
          "title": "去重权重字节",
          "mechanism": "按被访问专家集合估计权重读取"
        },
        {
          "title": "内核带宽",
          "mechanism": "以每专家行数与 kernel 有效带宽描述成本交叉。"
        },
        {
          "title": "去重收益判据",
          "mechanism": "忽略固定项差异时，去重的请求字节比 u 必须小于有效带宽比 r；不能以专家复用率直接推导节省时间。"
        }
      ],
      "engineering": "可作为 MoE 成本模型设计参照；Metal/CUDA/MLX 测量不可直接替代 Ascend 实测。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要及§2成本模型"
    }
  },
  "paper:DSpark": {
    "kind": "paper",
    "title": "DSpark",
    "href": "https://arxiv.org/abs/2607.05147v1",
    "summary": "置信估计与半自回归草稿。",
    "problem": "块并行草稿忽略后续位置对实际前序候选的条件依赖；固定验证全块还可能浪费高并发下的 target 工作。",
    "method": "并行主干产生表示，再以轻量 Markov 顺序头条件化于实际前序 token；自适应验证结合前缀接受估计和实测成本选择预算。",
    "outcome": "DeepSeek-V4真实流量，在匹配吞吐下相对生产MTP-1，V4-Flash每用户速率+60–85%，V4-Pro +57–78%。固定全块草稿成本仍存在；Appendix A分析事后候选筛选引入的采样偏差。",
    "locator": "arXiv v1 · §§3.1–3.2、4.3.3、5.1–5.4、Algorithm 1、Figs.6–8、Appendix A",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Xin Cheng",
      "Xingkai Yu",
      "Chenze Shao",
      "Jiashi Li",
      "Yunfan Xiong",
      "Yi Qian",
      "Jiaqi Zhu",
      "Shirong Ma",
      "Xiaokang Zhang",
      "Jiasheng Ye",
      "Qinyu Chen",
      "Chengqi Deng",
      "Jiping Yu",
      "Damai Dai",
      "Zhengyan Zhang",
      "Yixuan Wei",
      "Yixuan Tan",
      "Wenkai Yang",
      "Runxin Xu",
      "Yu Wu",
      "Zhean Xu",
      "Xuanyu Wang",
      "Muyang Chen",
      "Rui Tian",
      "Xiao Bi",
      "Zhewen Hao",
      "Shaoyuan Chen",
      "Huanqi Cao",
      "Wentao Zhang",
      "Anyi Xu",
      "Huishuai Zhang",
      "Dongyan Zhao",
      "Wenfeng Liang"
    ],
    "fullTitle": "DSpark: Confidence-Scheduled Speculative Decoding with Semi-Autoregressive Generation",
    "review": {
      "result": "匹配系统吞吐下，相对生产MTP-1：V4-Flash每用户生成速率+60–85%，V4-Pro +57–78%。置信校准ECE约从3–8%降至平均1%。",
      "conditions": "DeepSeek-V4-Flash/Pro真实线上流量；§5.1草稿三层MoE、SW attention 128、最大块5；置信校准分析见§4.3.3。",
      "limits": "架构与调度联合收益；Markov顺序成本和固定全块草稿仍存在；严格SLA低利用率基线不能当作代表性加速；Appendix A说明选择偏差。"
    },
    "evidenceRefs": [
      {
        "section": "§3.1–3.2 / Algorithm 1",
        "sourceUrl": "https://arxiv.org/html/2607.05147v1",
        "excerpt": "并行主干后接Markov头；校准条件置信度后累乘前缀生存率，用硬件step容量曲线联合决定请求预算。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§4.3.3 / Fig.6",
        "sourceUrl": "https://arxiv.org/html/2607.05147v1",
        "excerpt": "原置信预测ECE 3–8%，校准后平均约1%；排名能力与绝对校准均影响吞吐目标。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5.4 / Figs.7–8",
        "sourceUrl": "https://arxiv.org/html/2607.05147v1",
        "excerpt": "DeepSeek-V4真实流量、匹配系统吞吐：Flash 每用户生成速率+60–85%，Pro +57–78%；与生产MTP-1比较。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5.4 Limitations / Appendix A",
        "sourceUrl": "https://arxiv.org/html/2607.05147v1",
        "excerpt": "固定全块草稿仍有不可回收的成本；事后依赖抽样结果的筛选可能改变有效提议分布。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "在线高并发服务使用并行块草稿。",
      "impact": "独立位置预测导致后缀接受下降；全块验证挤占批容量。",
      "designs": [
        {
          "title": "半自回归头",
          "mechanism": "并行主干先产生块表示，Markov 头以实际前一候选为条件进行精化"
        },
        {
          "title": "置信校准",
          "mechanism": "估计并校准条件接受概率，累乘为前缀生存率"
        },
        {
          "title": "全局预算",
          "mechanism": "根据当前负载和实测 step 曲线选择各请求验证长度。"
        }
      ],
      "engineering": "论文 §5 记录 DeepSeek-V4 生产部署；公开引擎的具体支持及精确采样规则需按版本核对。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "架构、调度与线上实验章节"
    }
  },
  "vllm#63421": {
    "kind": "pr",
    "title": "vLLM #63421 · Triton 化 AV 预算选择",
    "href": "https://github.com/vllm-project/vllm/pull/63421",
    "status": "已合并",
    "summary": "消除服务中的重复编译并降低选择成本。",
    "problem": "AV 预算绑定原先依赖 torch.compile 动态形状，服务中出现重复编译与较高 host/device 选择成本。",
    "method": "将全局前缀候选预算选择替换为 warmup 时 JIT 的单次 Triton kernel，使用相同 top-k 选择规则。",
    "outcome": "H200 作者报告 host 76–90→约15 μs，GPU 85–100→22–30 μs；Qwen3-4B DSpark K7 GSM8K c16 4783→6803 tok/s，与预编译方案6756近似。收益包含消除编译停顿，不能归为纯 kernel 加速。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 63421,
    "fullTitle": "[Spec Decode] Replace torch.compile'd AV draft-budget selection with a Triton kernel",
    "mergedAt": "2026-10-26T21:25:24Z",
    "sourceRevision": "d28c23065300ee5b45dc9504f28a12be222d36bf",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/63421",
        "excerpt": "Replace adaptive verification's `torch.compile(dynamic=True)` draft-budget selection with a single-launch Triton kernel, JIT'd once in `warmup_kernels`. This removes the mid-serving compile stalls and cuts the host cost …",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/63421",
        "excerpt": "**End to end, Qwen3-4B + `deepseek-ai/dspark_qwen3_4b_block7`.** Setup: 7 speculative tokens, probabilistic drafts, GSM8K 1-shot, 128 prompts, concurrency 16, 1×H200. All arms use the same build at `d561af5df`, run in al…",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/63421",
        "excerpt": "- **Why not keep the compile.** The op is about six tiny kernels and is bound by host launch overhead. Compiled it saves only ~0–20 µs over eager, and it still costs ~80 µs of host time on every binding step. It runs eag…",
        "kind": "原文摘录"
      },
      {
        "section": "Claims / Validation · H200",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/63421",
        "excerpt": "host76–90→约15 μs，GPU85–100→22–30 μs；Qwen3-4B+DSpark c16的GSM8K吞吐中位数4783→6803 tok/s，预编译对照6756 tok/s；稳态TTFT/TPOT不变。",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 H200、CUDA；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "host 76–90→约15 μs，GPU 85–100→22–30 μs；4783→6803 tok/s，预编译方案6756 tok/s。",
      "conditions": "H200；Qwen3-4B、DSpark K7、GSM8K、c16。",
      "limits": "收益包含消除编译停顿，不等于纯 kernel 加速。"
    }
  },
  "paper:ForeSpark": {
    "kind": "paper",
    "title": "ForeSpark",
    "href": "https://arxiv.org/abs/2611.13442v2",
    "summary": "联合草稿与验证预算。",
    "problem": "仅在草稿生成后裁剪验证候选，无法追回已支付的并行草稿成本；重载下两阶段争夺计算预算。",
    "method": "在草稿前估计每请求候选生成价值并分配草稿位置；生成后再用更充分的候选信息分配验证预算，以 joint scheduling 减少两侧无效工作。",
    "outcome": "Qwen3-14B TP8 H100，ShareGPT-Decode匹配交互速率，相对同草稿无JS最高1.37×吞吐。ShareGPT-E2E双SLO达标率90%时容量相对最强基线1.20×；温度1相对DSpark最高1.76×吞吐。极重纯decode负载AR仍有最高吞吐。",
    "locator": "arXiv v2 · §§5–6、7.1–7.5、Figs.8–9、12c",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Jaeyong Song",
      "Daniel Wang",
      "Pratyush Patel",
      "Jonny Kong",
      "Preyas Shah",
      "Shobhit Kanaujia"
    ],
    "fullTitle": "ForeSpark: Joint Draft and Verification Budget Scheduling for Parallel Speculative Decoding",
    "review": {
      "result": "Qwen3-14B ShareGPT-Decode 相对同草稿无JS最高1.37×、DSpark 1.77×吞吐（匹配交互）；E2E 90%双SLO容量相对最强基线1.20×；温度1相对DSpark最高1.76×。",
      "conditions": "vLLM 0.30.0，Qwen3-14B BF16 TP8、8×H100 96GB；K最大15，默认greedy，ShareGPT；温度1另见§7.5。",
      "limits": "高负载收益取决于实际变长执行及估计器开销；Qwen3-14B纯decode最高负载AR仍有最高吞吐；采样实验不单独证明分布等价。"
    },
    "evidenceRefs": [
      {
        "section": "§5.2–5.4 / §6",
        "sourceUrl": "https://arxiv.org/html/2611.13442v2",
        "excerpt": "用目标当前特征在生成前估计不同草稿长度，联合分配，再根据生成后的估计分配验证；TP rank0广播保证一致。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§7.1–7.2 / Fig.8",
        "sourceUrl": "https://arxiv.org/html/2611.13442v2",
        "excerpt": "Qwen3-14B, TP8 H100, greedy, K≤15: ShareGPT-Decode 匹配交互速率时，相对同草稿无JS最多1.37×、DSpark 1.77×、最强基线1.31×。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§7.2 / Fig.9",
        "sourceUrl": "https://arxiv.org/html/2611.13442v2",
        "excerpt": "ShareGPT-E2E, TTFT与TPOT同时达标率90%：Qwen3-14B相对最强基线1.20×、DSpark 1.51×请求到达容量。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§7.5 / Fig.12c",
        "sourceUrl": "https://arxiv.org/html/2611.13442v2",
        "excerpt": "Qwen3-14B ShareGPT-E2E 温度1.0，相对BW、DSpark、AR吞吐最高1.39×/1.76×/1.70×；是采样性能证据而非单独分布证明。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "并行块草稿且高负载下共享设备预算。",
      "impact": "事后裁剪验证无法追回草稿已经执行的工作。",
      "designs": [
        {
          "title": "草稿前估计",
          "mechanism": "用当前目标特征估计各长度的有效进度"
        },
        {
          "title": "联合调度",
          "mechanism": "同时决定批内草稿和验证长度"
        },
        {
          "title": "草稿后分配",
          "mechanism": "利用更完整的信息重新分配验证位置。"
        }
      ],
      "engineering": "要求草稿实际执行形状随长度变化；仅缩短验证长度无法获得同等收益。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "架构、实现与实验章节"
    }
  },
  "paper:EVICT": {
    "kind": "paper",
    "title": "EVICT",
    "href": "https://aclanthology.org/2026.findings-emnlp.380/",
    "summary": "成本感知候选验证。",
    "problem": "MoE 验证较宽候选树时会激活额外专家；最大接受长度未必对应最高有效输出率。",
    "method": "在 EAGLE 类候选树上，以前缀接受概率和预标定的验证长度—时延曲线评估收益，保留祖先闭合的候选子树再执行 target。",
    "outcome": "Qwen3-30B-A3B，SGLang batch1，六任务平均tok/s：T=0 AR144.46、EAGLE-3 176.34、EVICT202.82；T=1分别141.40、170.11、195.17。启动时长度曲线为平均代价代理，并非实际专家集合和跨rank等待模型。",
    "locator": "EMNLP Findings 2026 · §§3.2–3.3、Table 1, pp.8028–8029",
    "venue": "Findings EMNLP 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Lehan Pan",
      "Ziyang Tao",
      "Xiao Wang",
      "Zhimeng Zhao",
      "Meng Wang",
      "Yanyong Zhang"
    ],
    "fullTitle": "Making Every Verified Token Count: Adaptive Verification for MoE Speculative Decoding",
    "review": {
      "result": "六任务平均tok/s：T=0 AR144.46/EAGLE-3 176.34/EVICT202.82；T=1 AR141.40/EAGLE-3 170.11/EVICT195.17。",
      "conditions": "Qwen3-30B-A3B，A100 80GB，SGLang，主实验batch1；Alpaca、GSM8K、HumanEval、QA、MT-Bench、CNN/DM；Table 1。",
      "limits": "长度查表代表平均成本，不是逐轮专家集合或多rank等待的精确预测；批量另有实验条件。"
    },
    "evidenceRefs": [
      {
        "section": "§3.2.2–3.2.3 Eqs.(9–10), pp.8028–8029",
        "sourceUrl": "https://aclanthology.org/2026.findings-emnlp.380.pdf",
        "excerpt": "最大化候选前缀期望输出与启动时测得平均step成本之比；成本不是本轮具体专家集合的精确预测。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§3.3, p.8029",
        "sourceUrl": "https://aclanthology.org/2026.findings-emnlp.380.pdf",
        "excerpt": "SGLang预捕获多个目标验证宽度的CUDA Graph；将在线选择融合到draft graph。",
        "kind": "原文数据摘要"
      },
      {
        "section": "Table 1, p.8029",
        "sourceUrl": "https://aclanthology.org/2026.findings-emnlp.380.pdf",
        "excerpt": "Qwen3-30B-A3B六任务平均tok/s：T=0 AR144.46 / EAGLE-3 176.34 / EVICT202.82；T=1 AR141.40 / EAGLE-3 170.11 / EVICT195.17。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "小批、低时延的 MoE 树验证。",
      "impact": "更多节点触发更多专家，接受收益未必覆盖额外成本。",
      "designs": [
        {
          "title": "收益排序",
          "mechanism": "以节点分数累计估计候选前缀的期望有效进度"
        },
        {
          "title": "代价查表",
          "mechanism": "启动时对可用验证长度画像，选择收益/成本最大者"
        },
        {
          "title": "图执行",
          "mechanism": "预捕获不同验证长度的目标图，将在线选择融合进草稿图。"
        }
      ],
      "engineering": "论文 §3.3 为 SGLang CUDA Graph 集成；迁移需支持变长验证与相应执行图。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法与实验表"
    }
  },
  "paper:HybridSpec": {
    "kind": "paper",
    "title": "HybridSpec",
    "href": "https://arxiv.org/abs/2611.04055v1",
    "summary": "利用模型架构和早期路由信息决定验证长度。",
    "problem": "GDN+MoE 目标中，宽验证既增加专家权重访问，又需要保存或恢复递推状态，统一固定长度不一定经济。",
    "method": "使用初始 GDN/路由处理预选长度及可能新增位置，用首层路由修正后续验证成本；保留紧凑逐位置递推因子，接受后重建有效状态。",
    "outcome": "Qwen3.6-35B-A3B、A100、SPEED-Bench、greedy、同 DFlash，1.37→1.83× AR；近似轮次 23.0→16.3 ms、每轮输出 4.79→4.57。收益包含预算和恢复，不能直接相加；四客户端实验采用统一验证长度。",
    "locator": "§§3.2–4.4、Tables 1/3、Appendix E.7",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Haiyu Wang",
      "Sai Qian Zhang",
      "Zechun Liu",
      "Steven Li"
    ],
    "fullTitle": "HybridSpec: Throughput-Aware Speculative Decoding for Hybrid GDN-MoE Models",
    "review": {
      "result": "三模型相对AR：HybridSpec 1.88/1.83/1.75×，DFlash 1.45/1.37/1.32×；Qwen3.6消融固定长度7 1.54×、仅nominal routing 1.73×、默认GDN kernel 1.74×。",
      "conditions": "Qwen3.5-35B-A3B / Qwen3.6-35B-A3B / Qwen3.5-122B-A10B，单请求greedy，SPEED-Bench七类任务，post-prefill decode吞吐；Table 3为Qwen3.6。",
      "limits": "长度消融同时移除两阶段验证和路由修正；各项增益不可相加。四客户端采用统一验证长度；非动态高并发收益。"
    },
    "evidenceRefs": [
      {
        "section": "§§3.2–4.4、Tables 1/3、Appendix E.7",
        "sourceUrl": "https://arxiv.org/abs/2611.04055v1",
        "excerpt": "Qwen3.6-35B-A3B、A100、SPEED-Bench、greedy、同 DFlash，1.37→1.83× AR；近似轮次 23.0→16.3 ms、每轮输出 4.79→4.57。收益包含预算和恢复，不能直接相加；四客户端实验采用统一验证长度。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract / Fig.1",
        "excerpt": "Qwen3.6-35B-A3B 验证长度4→16，验证时间+71%；Dense Qwen3-4B +4–6%。首个MoE router前多处理一枚候选，之后按路由修正决定是否继续。",
        "sourceUrl": "https://arxiv.org/abs/2611.04055",
        "kind": "原文数据摘要"
      },
      {
        "section": "§4.2 Table 1",
        "excerpt": "三个模型相对AR：DFlash 1.45/1.37/1.32×，EVICT 1.59/1.51/1.65×，HybridSpec 1.88/1.83/1.75×。单请求greedy、七类任务的平均SR。",
        "sourceUrl": "https://arxiv.org/abs/2611.04055",
        "kind": "原文数据摘要"
      },
      {
        "section": "§4.3 Table 3",
        "excerpt": "Qwen3.6-35B-A3B：完整1.83×；固定长度7为1.54×、仅nominal routing 1.73×、默认SGLang GDN kernel 1.74×、vanilla DFlash 1.37×；长度选择消融同时去掉两阶段和路由修正。",
        "sourceUrl": "https://arxiv.org/abs/2611.04055",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "GDN 与 MoE 混合模型的投机执行。",
      "impact": "验证变宽同时增加专家访问和递推状态维护代价。",
      "designs": [
        {
          "title": "路由感知",
          "mechanism": "使用前段 GDN/路由信息修正后续验证成本"
        },
        {
          "title": "状态因子",
          "mechanism": "保存紧凑逐位置因子并在接受后重建状态。"
        }
      ],
      "engineering": "对应混合模型的成本和状态契约；与现有引擎的 RecoverSSM 接口需单独匹配。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要、方法与Tables 1–3"
    }
  },
  "vllm#66612": {
    "kind": "pr",
    "title": "vLLM #66612 · 按实际 K 收缩 DFlash 草稿",
    "href": "https://github.com/vllm-project/vllm/pull/66612",
    "status": "开放",
    "summary": "动态 K 减少逻辑长度后，草稿不再总以最大宽度执行。",
    "problem": "Dynamic SD 将逻辑 K 减小后，DFlash/DFlash2 仍按最大 K7 运行草稿 query pass。",
    "method": "新增 opt-in narrow flag，以实际 K+1 行执行草稿，按宽度准备可用执行图。",
    "outcome": "单 H100 Qwen3-8B、MT-Bench greedy、c128：DFlash2 11331→13917 tok/s（+22.8%），最佳静态 K1 为14203；plain DFlash 接受长度1.67→1.62。额外图宽度与质量变化使该功能默认关闭。作者记录图数量53→207、捕获+2秒、显存1.49→1.50GiB；8个greedy prompts中7个逐字匹配。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 66612,
    "fullTitle": "[Spec Decode] Narrow the DFlash/DFlash2 draft block to the scheduled K under dynamic SD",
    "sourceRevision": "18ab3ccddc254ea6b197a6baa9545f0cc558d3da",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/66612",
        "excerpt": "Under a dynamic speculative-decoding schedule, the DFlash query pass always runs on `1 + num_speculative_tokens` positions per request, so a step that drafts K=1 still pays the K=7 drafter cost. This adds an opt-in `narr…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/66612",
        "excerpt": "1x H100 80GB per server, `Qwen/Qwen3-8B`, K=7, schedule `[[1,24,7],[25,48,5],[49,96,3],[97,128,1]]`, `vllm bench serve` on `philschmid/mt-bench`, 512 output tokens, temperature 0, prefix caching off, `--max-num-seqs 128`…",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/66612",
        "excerpt": "**Tradeoffs.** Opt-in because the mask positions of a block attend to each other, so a shorter block can change the drafts: plain DFlash's acceptance length dropped 3% here while DFlash2's did not. Narrowing adds per-wid…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation · DFlash2 dynamic rows, c=128",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/66612",
        "excerpt": "dynamic: 11331 tok/s, ITL 18.49 ms, AL 1.74; dynamic + narrowing: 13917 tok/s, ITL 14.74 ms, AL 1.73; static K=1: 14203 tok/s, ITL 14.40 ms, AL 1.72.",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 H100、CUDA、B300；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "DFlash2 输出11331→13917 tok/s（+22.8%）；最佳静态K1为14203。plain DFlash AL 1.67→1.62；图53→207，捕获+2 s，显存1.49→1.50 GiB；greedy 7/8逐字匹配。",
      "conditions": "单H100 80GB；Qwen3-8B、MT-Bench、greedy、K最大7、c128；512输出token，prefix caching关闭。",
      "limits": "默认关闭；块内 mask 交互使宽度变化可能改变草稿；DSpark、XPress、LiLiCorr 不支持此 flag。"
    }
  },
  "vllm#68129": {
    "kind": "pr",
    "title": "vLLM #68129 · 避免验证宽度触发 prefill plan",
    "href": "https://github.com/vllm-project/vllm/pull/68129",
    "status": "已合并",
    "summary": "Step5 SWA 的均匀验证不再受四行阈值限制。",
    "problem": "Step5 PrimTS SWA 的 decode plan 原仅允许均匀 q_len≤4，MTP6 等更长验证落入 prefill plan。",
    "method": "扩大允许的均匀验证 query 长度至配置的 K+1，复用 paged decode 路径并添加回归测试。",
    "outcome": "4×GB300、TP4+EP、FP8 KV、MTP6、random 1024/512，c64 1155→1250 tok/s（+8.2%），c1 62→61。依赖 PrimTS SWA 及均匀布局，非一般 Attention 提速。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 68129,
    "fullTitle": "[Perf][Step5] Keep PrimTS SWA verify batches on the decode plan",
    "mergedAt": "2026-11-19T04:08:47Z",
    "sourceRevision": "e1d79317d4a0b869d90c3e8e7428b551dadac2ce",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68129",
        "excerpt": "Follow-up to #62550. PrimTS SWA attention now keeps speculative verify batches on its paged decode plan for every draft length, instead of only up to four query tokens.",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68129",
        "excerpt": "Step5, TP4 + EP, PrimTS attention, FP8 KV, MTP `num_speculative_tokens=6`, `--block-size 64`, random 1024 in / 512 out, steady-state round. Both arms include #66951, which this configuration needs to start (see Details).",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68129",
        "excerpt": "`Step5PrimsTSSWA` picked the decode plan only for uniform batches with `qlen <= 4`, while PrimTS routing and Step5 prefill planning treat uniform batches up to `num_speculative_tokens + 1` as decode. On uniform batches, …",
        "kind": "原文摘录"
      },
      {
        "section": "Validation / Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68129",
        "excerpt": "4×GB300、TP4+EP、FP8 KV、MTP6、随机1024/512：c64 1155→1250、c16 474→491、c1 62→61 tok/s；BF16 KV不受影响，decode阈值max(4,K+1)。",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 GB300、CUDA、H200；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "c64 1155→1250 tok/s（+8.2%）；c1 62→61。",
      "conditions": "4×GB300、TP4+EP、FP8 KV、MTP6、random 1024/512。",
      "limits": "PrimTS SWA、均匀布局；非一般 Attention 提速。"
    }
  },
  "vllm-ascend#23808": {
    "kind": "pr",
    "title": "vLLM-Ascend #23808 · MegaTree 动态节点预算",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/23808",
    "status": "开放",
    "summary": "根据并发裁剪祖先闭合的候选树，并匹配图宽度。",
    "problem": "固定 MegaTree 节点预算在并发上升时仍可能让 target 验证过多候选。",
    "method": "MRV2 scheduler 根据运行请求数裁剪祖先闭合的树前缀；async 保留完整 proposal 以便下一轮增宽，均匀批匹配 ACLGraph。",
    "outcome": "提供可配置节点预算及 eager fallback；依赖 #23324，PR 测试栏尚未完成，暂无可核查性能收益。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 23808,
    "fullTitle": "[Feature][Spec Decode] Add adaptive tree node budgets on Ascend",
    "sourceRevision": "decadb414354ac2f77d5a071c56354754ed4098b",
    "evidenceRefs": [
      {
        "section": "Does this PR introduce any user-facing change?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23808",
        "excerpt": "Set tree_spec_config.budget_by_batch_size in additional_config to enable adaptive budgets. Omitting the field keeps the fixed-budget behavior.",
        "kind": "原文摘录"
      },
      {
        "section": "What this PR does / How was this patch tested?",
        "excerpt": "按running decode请求数选预算：配置32、[[4,16],[8,8]]时<4请求32节点，4–7请求16，≥8请求8；保留祖先闭合前缀，非兼容capture走eager。测试栏仍为todo。",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23808",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "可配置节点预算与 eager fallback；暂无可核查性能收益。",
      "conditions": "依赖 #23324；测试栏尚未完成。",
      "limits": "不能由接口实现推断变长树的性能收益或硬件支持。"
    }
  },
  "paper:BatchSpec": {
    "kind": "paper",
    "title": "BatchSpec",
    "href": "https://aclanthology.org/2026.findings-emnlp.498/",
    "summary": "批内不规则状态与 Hybrid 验证。",
    "problem": "矩形、右对齐批处理在各请求接受长度不同后，位置编号、mask 与 KV 可能失去同步，导致错误序列。",
    "method": "EQSPEC 重新对齐序列与缓存以适应不同长度；EXSPEC 将同长度请求分组，降低重新对齐开销。区分状态错误与批相关浮点差异。",
    "outcome": "SpecBench 三个模型族，EXSPEC 在 batch8 达到3×吞吐、95%相对普通解码 exact match；作者将剩余差异归因于浮点非确定性。EQSPEC 付出对齐成本，EXSPEC 约束组批；不能将 greedy 一致性直接解释为随机分布等价。",
    "locator": "Abstract、§§2–4、Tables 2/4",
    "venue": "Findings EMNLP 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Ranran Haoran Zhang",
      "Soumik Dey",
      "Ashirbad Mishra",
      "Hansi Wu",
      "Binbin Li",
      "Rui Zhang"
    ],
    "fullTitle": "Correctness Forensics for Batch Speculative Decoding: Diagnosing the Ragged Tensor Problem",
    "review": {
      "result": "EXSPEC batch8达3×吞吐、95%相对普通解码exact match。",
      "conditions": "SpecBench、三个模型族；剩余差异作者归因于浮点非确定性。",
      "limits": "EQSPEC有对齐成本，EXSPEC约束组批；greedy一致性不等同随机分布等价。"
    },
    "evidenceRefs": [
      {
        "section": "Abstract、§§2–4、Tables 2/4",
        "sourceUrl": "https://aclanthology.org/2026.findings-emnlp.498/",
        "excerpt": "SpecBench 三个模型族，EXSPEC 在 batch8 达到3×吞吐、95%相对普通解码 exact match；作者将剩余差异归因于浮点非确定性。EQSPEC 付出对齐成本，EXSPEC 约束组批；不能将 greedy 一致性直接解释为随机分布等价。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://aclanthology.org/2026.findings-emnlp.498/",
        "excerpt": "EQSPEC 通过恢复矩形批中位置与序列的不变量解决 ragged tensor；EXSPEC 以相同长度组批避免重对齐。在 SpecBench 三个模型族中，batch 8 报告最高 3× 吞吐、95% exact match；剩余差异归因于浮点非确定性。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "矩形右对齐的多请求投机批。",
      "impact": "各请求接受长度不同可能使 mask、位置编号及缓存失配。",
      "designs": [
        {
          "title": "EQSPEC",
          "mechanism": "重新对齐序列与缓存以容纳变长接受"
        },
        {
          "title": "EXSPEC",
          "mechanism": "按长度分组，减少对齐操作。"
        }
      ],
      "engineering": "适用于存在 ragged tensor 布局问题的批实现；应以具体 cache layout 和数值一致性契约为准。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "paper:Twig": {
    "kind": "paper",
    "title": "Twig",
    "href": "https://arxiv.org/abs/2608.01651v2",
    "summary": "因子化递推状态与树形验证。",
    "problem": "Hybrid Attention 树验证中逐节点递推存在串行依赖，保存每个节点完整矩阵状态也消耗大量内存。",
    "method": "将 gated delta 递推改写为祖先掩码下的三角系统，按值通道分块并行计算，保存紧凑因子并只重建接受路径。",
    "outcome": "作者报告 tree-verify kernel 3.4–7.7×、离线解码最高 4.72× AR（不同层级）。Qwen3.5-9B 相对 FP64 参考，Twig 状态最大 NRMSE 4.42×10⁻⁷；有限精度、树深和资源占用决定适用性。",
    "locator": "arXiv v2 · §§IV-A–D、V、VI-B/VI-E/VI-F/VI-I、Table VII",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Li Wang",
      "Yi Su",
      "Xiabao Wu",
      "Chiran You",
      "Yongchao Liu",
      "Zhan Qiu",
      "Juelu Zhang",
      "Jiajun Zheng",
      "Fangxin Liu",
      "Jie Zhang",
      "Chen Tian",
      "Chengying Huan"
    ],
    "fullTitle": "Twig: Parallel and Memory-Efficient Tree Speculative Decoding for Hybrid-Attention LLMs",
    "review": {
      "result": "单层tree verify 3.4–7.7×；A100 B16 822→110 μs，GB10 B16 3420→443 μs；离线最高4.72× AR、2.03×最强tree baseline。",
      "conditions": "Qwen3.5-9B kernel对照同proposal tree与draft输出；A100/GB10，B1/B16；离线跨四模型。",
      "limits": "kernel与端到端分母不同；数值精度、树深、资源占用及状态commit决定适用性。"
    },
    "evidenceRefs": [
      {
        "section": "§IV-A–D",
        "sourceUrl": "https://arxiv.org/html/2608.01651v2",
        "excerpt": "祖先依赖改写为三角系统；value-tiled并行verify，状态以逐token因子保存，仅重建接受路径。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§VI-F Table VII",
        "sourceUrl": "https://arxiv.org/html/2608.01651v2",
        "excerpt": "Qwen3.5-9B同候选树/草稿输出：A100 B1 174→50.6 μs、B16 822→110 μs；GB10 B1 333→66.6 μs、B16 3420→443 μs。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§VI-B/VI-E",
        "sourceUrl": "https://arxiv.org/html/2608.01651v2",
        "excerpt": "离线吞吐最高4.72× SGLang AR、2.03×最强tree baseline；线上agent的指标与离线核时长分开。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "带 gated delta 递推层的 Hybrid Attention 树验证。",
      "impact": "祖先状态串行依赖与逐节点完整状态快照限制吞吐。",
      "designs": [
        {
          "title": "并行验证",
          "mechanism": "将祖先递推改写为三角系统"
        },
        {
          "title": "Value tiling",
          "mechanism": "按值通道分块，组织并行核"
        },
        {
          "title": "因子化状态",
          "mechanism": "只在接受路径上重建提交状态。"
        }
      ],
      "engineering": "论文有生产引擎集成章节；移植需复核递推数值、树 mask 与物理缓存提交接口。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法、性能与状态章节"
    }
  },
  "sglang#40001": {
    "kind": "pr",
    "title": "SGLang #40001 · PP 与 Hybrid 状态提交",
    "href": "https://github.com/sgl-project/sglang/pull/40001",
    "status": "已合并",
    "summary": "修复非末级 PP 状态未提交与 microbatch 配对错误。",
    "problem": "PP 的非末级 stage 未提交 KDA/Mamba 接受状态；PP4 的延迟接受结果还可能配错 microbatch 或被覆写 scratch。",
    "method": "各 stage 按回传接受信息提交状态，并将目标 slot 与暂存行关联到对应 microbatch，避免使用另一轮 forward metadata。",
    "outcome": "GB300、GSM8K-200、GLM-5.3-Flash PP2×TP2+MTP，0.745→0.990，AL 3.51→3.39；PP4 从崩溃到0.990。修复的是状态一致性，不是性能提升；准确率检查不等同于分布证明。",
    "locator": "PR description · Motivation / Modifications / Validation",
    "checkedAt": "2026-12-01",
    "repository": "sgl-project/sglang",
    "number": 40001,
    "fullTitle": "[Spec][PP] Fix hybrid recurrent-state commit and micro-batch pairing under PP x speculative decoding",
    "mergedAt": "2026-09-30T20:05:40Z",
    "sourceRevision": "78ca48b8908f027557591b118f49d9236a0b32b9",
    "evidenceRefs": [
      {
        "section": "Motivation",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/40001",
        "excerpt": "2. **With more than two stages the relayed accept result is paired with the wrong micro-batch.** The commit hook took its destination slots from the backend's active `forward_metadata`, which on a non-last stage still be…",
        "kind": "原文摘录"
      },
      {
        "section": "Accuracy / validation (GB300, GSM8K 200 questions, `SGLANG_ENABLE_PP_SPEC=1`, EAGLE/MTP steps 3 topk 1)",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/40001",
        "excerpt": "Tests: `test/registered/e2e/pp/test_pp_spec.py::TestPPSpecHybridConsistency` (Qwen3.5-4B with its own MTP head, `--language-only`, PP1 vs PP2 on GSM8K-256 with the shared 2% score and accept-length floors) replaces the e…",
        "kind": "原文摘录"
      },
      {
        "section": "Accuracy / validation",
        "excerpt": "GB300、GSM8K 200题、MTP steps3 topk1：GLM-5.3-Flash PP2×TP2准确率0.745→0.990、AL3.51→3.39；TP4 baseline 0.985/3.40；PP4×TP1 crash→0.990/3.39；非hybrid DeepSeek-V4 PP2保持0.985。",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/40001",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 GB300；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "准确率0.745→0.990，AL 3.51→3.39；PP4从崩溃到0.990。",
      "conditions": "GB300、GSM8K-200、GLM-5.3-Flash PP2×TP2+MTP。",
      "limits": "状态一致性修复，非性能提升；准确率不等于分布证明。"
    }
  },
  "paper:ReplaySSM": {
    "kind": "paper",
    "title": "ReplaySSM",
    "href": "https://arxiv.org/abs/2610.13778v1",
    "summary": "以检查点与记录重建递推状态。",
    "problem": "每个验证位置保存完整递推矩阵会放大中间状态容量和写流量，拒绝后还需恢复接受边界。",
    "method": "保留递推 checkpoint 与近期输入记录，验证不逐位置写完整状态；提交时更新有效记录边界，刷新时只将已接受输入回放入 checkpoint。",
    "outcome": "论文摘要报告batch256四种混合模型标准解码相对tuned vLLM 1.20–1.47×，两种120B级模型投机吞吐约1.8× vLLM SpecDec；主导状态流量约减半。回放输入、刷新周期与精度契约仍需计入，不是纯回滚加速。",
    "locator": "arXiv v1 · §§3.4–5.2、7、Eq.(6)、Appendices B.3/D",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Ze-Wei Liou",
      "Harris Nover",
      "Amey Naik",
      "Andrii Skliar",
      "Igor Shovkun",
      "Ido Shahaf",
      "Tri Dao"
    ],
    "fullTitle": "ReplaySSM: Cache SSM Inputs, Not State",
    "review": {
      "result": "batch256标准解码1.20–1.47× tuned vLLM；两个120B级模型投机吞吐约1.8× vLLM SD；主导状态流量约减半。",
      "conditions": "四种Mamba-2/GDN混合模型；论文vLLM实现，§7及Appendix E。",
      "limits": "需计入输入回放、刷新周期、精度和cache生命周期；收益不是单一回滚加速。"
    },
    "evidenceRefs": [
      {
        "section": "§3.4–5.1",
        "sourceUrl": "https://arxiv.org/html/2610.13778v1",
        "excerpt": "将递推状态表示为checkpoint+近期输入，延迟刷新完整状态，接受后更新buffer边界；主导state traffic约减半。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5.2 Eq.(6) / Appendix B.3",
        "sourceUrl": "https://arxiv.org/html/2610.13778v1",
        "excerpt": "output-only verifier对Mamba-2直接计算readout；GDN先解T×T三角系统，无需逐候选物化完整矩阵。",
        "kind": "原文数据摘要"
      },
      {
        "section": "Abstract / §7",
        "sourceUrl": "https://arxiv.org/html/2610.13778v1",
        "excerpt": "batch256四种混合模型标准解码1.20–1.47× tuned vLLM；两个120B级模型投机吞吐约1.8× vLLM SD。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "Mamba-2/GDN 混合模型的标准与投机解码。",
      "impact": "频繁完整状态读写使低算术强度递推受访存限制，状态回滚也昂贵。",
      "designs": [
        {
          "title": "Checkpoint 与输入记录",
          "mechanism": "延迟刷新完整状态，拒绝时移动有效输入边界"
        },
        {
          "title": "Output-only verification",
          "mechanism": "不物化未被消费的候选中间状态，直接计算 readout。"
        }
      ],
      "engineering": "论文在 vLLM 上实现 Mamba-2/GDN；其他后端须匹配回放窗口、刷新和精度契约。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法、公式与评测章节"
    }
  },
  "vllm#66595": {
    "kind": "pr",
    "title": "vLLM #66595 · 在下一次验证中回放接受 token",
    "href": "https://github.com/vllm-project/vllm/pull/66595",
    "status": "开放",
    "summary": "采样后只记录待提交计数，缓存边界和请求离开时仍完成提交。",
    "problem": "KDA RecoverSSM 每轮采样后立即 flush/commit，限制 replay 与下一次验证的组合。",
    "method": "把上一轮已接受 token 的回放放到下一次 verify；采样后只记录 pending count，缓存块完成、请求退出/抢占时先 fold。",
    "outcome": "GLM-5.3-Flash TP4 MTP5 FP32 KDA state，c128 输出吞吐+5.4%；verify+commit batch1 0.97×，batch8–128 1.03–1.13×。需遵守 APC align、请求生命周期与 checkpoint 边界。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 66595,
    "fullTitle": "[KDA][Spec Decode] RecoverSSM: replay the accepted tokens in the next verify",
    "sourceRevision": "cdced7fb9741c8eca9661c56883ea9828b90fcd3",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/66595",
        "excerpt": "The Triton KDA RecoverSSM verify replays each request's accepted tokens of its last verify into its checkpoint, so the commit after sampling only records the count (deferred). The pending counts live in MRV2's `RecoverSS…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/66595",
        "excerpt": "**End to end, GLM-5.3-Flash** on one GB200 node: TP4, MTP 5, FP32 KDA state, prefix caching, `--gpu-memory-utilization 0.85` (at the default the MTP drafter's indexer OOMs in CUDA graph capture, on main too). GLM's stock…",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/66595",
        "excerpt": "- **Verify.** `_kda_recoverssm_verify_kernel` (deferred) loads the request slot's `pending` count, replays those tokens from the slot's records into the checkpoint in place (the recurrence of the commit, no extra state t…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation · throughput and verify+commit",
        "excerpt": "GB200 TP4 GLM-5.3-Flash MTP5 FP32 KDA；synthetic AL3.61、random1024/1024、每行单次运行：c16 3158→3183、c128 9275→9780 tok/s；后者TPOT12.99→12.28ms。microbench batch1 0.371→0.383ms、batch8 0.785→0.695、batch128 8.864→7.950。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/66595",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 GB200、CUDA；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "c128输出吞吐+5.4%；verify+commit batch1 0.97×、batch8–128 1.03–1.13×。",
      "conditions": "GLM-5.3-Flash、TP4、MTP5、FP32 KDA state。；作者吞吐对照为synthetic AL3.61、random1024/1024，每行单次运行。",
      "limits": "APC align、请求生命周期与checkpoint边界需遵守。；合成接受率测量不等于真实任务吞吐，HumanEval等结果需按原表分别解释。"
    }
  },
  "vllm-ascend#23335": {
    "kind": "pr",
    "title": "vLLM-Ascend #23335 · 异步 RecoverSSM 与 CPU 长度同步",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/23335",
    "status": "开放",
    "summary": "侧流提交与图回放；同版本异步消融未证明稳定净收益。",
    "problem": "RecoverSSM 的 CPU 长度快照等待及采样后恢复工作阻塞下一阶段；多个恢复组分别发射还产生开销。",
    "method": "登记可直接消费设备长度的 backend/builder，producer/consumer 同步跳过；侧流 Plan/Compact/Commit，ready/done 与所有权 fence，兼容组共享 graph replay，启动前预算 graph 内存。",
    "outcome": "2026-11-30 A5同版本消融：capture+async / capture+sync 输出10072.487 / 10106.231 tok/s，平均TPOT15.841 / 15.817 ms；稳定子集10905.083 / 10780.194 tok/s，方向相反。单次配对实验未证明异步稳定净收益，作者建议此负载优先opt-in capture+sync。历史不同冻结源码Off/TileLang联合结果9440.956→10158.420 tok/s（+7.60%），TPOT17.032→15.712 ms，不可归因于async或CPU同步消除。测量使用clean composition直接子提交，实验cap显式64，非clean HEAD实测。PP=PCP=DCP=1；D prefix关闭，async/capture默认关闭；主线HEAD硬件CI待完成。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 23335,
    "fullTitle": "[Performance] Optimize Qwen RecoverSSM scheduling and CPU synchronization",
    "sourceRevision": "bc07b65265087a7be11ed3f8659788d955f7aca8",
    "evidenceRefs": [
      {
        "section": "Final A5 integration validation (2026-11-30)",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23335",
        "excerpt": "组合9b8d885；CPU回归1209通过/15跳过；实际NPU测量为子提交9ecfbd7（显式默认64），不是clean组合新实测。",
        "kind": "原文数据摘要"
      },
      {
        "section": "Same-version serial/parallel ablation",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23335",
        "excerpt": "Capture+async / capture+sync：10072.487 / 10106.231 tok/s，15.841 / 15.817 ms mean TPOT；稳定808请求子集10905.083 / 10780.194 tok/s。作者明确指出未证明稳定净收益。",
        "kind": "原文数据摘要"
      },
      {
        "section": "Historical joint RecoverSSM benefit (different frozen source)",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23335",
        "excerpt": "历史Off/TileLang集成98240e9a9：9440.956 / 10158.420 tok/s，17.032 / 15.712 ms TPOT。不能与新消融交叉计算，亦非单独async或CPU同步优化收益。",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "同版本 async/sync 10072.487/10106.231 tok/s，TPOT15.841/15.817 ms；稳定子集10905.083/10780.194 tok/s，未证明稳定净收益。历史联合Off/TileLang +7.60%为不同冻结源码，不是async单项。",
      "conditions": "A5 P4+D4、TP2×DP2/EP4、W4A8全48层、C192/N1000、输入16396/输出1024、MTP3、BF16 SSM；P prefix on/D prefix off；两组capture/merge均开启，唯一启动参数差异async_commit。测量子提交9ecfbd7，clean组合9b8d885。",
      "limits": "单次配对，子集与全量方向相反；长任务区间重叠非成本消除。默认开关关闭，colocated APC和更宽拓扑未覆盖，clean HEAD硬件CI仍待。"
    }
  },
  "vllm-ascend#22548": {
    "kind": "pr",
    "title": "vLLM-Ascend #22548 · TileLang RecoverSSM 算子",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/22548",
    "status": "开放",
    "summary": "A3 专用四 token verify、commit 与 PLE compact。",
    "problem": "A3 GDN 恢复的 verify、checkpoint commit 与 PLE 卷积历史 compact 在小宽度场景存在访存和执行开销。",
    "method": "TileLang 四 token verify 批量组织跨步读写及 gate preprocessing，多层 checkpoint commit、PLE compact 保留参考 FP32 递推及 BF16 舍入点。",
    "outcome": "A3 Qwen 集成版本、DP2/TP0、c62、MTP3、15 active rows：四-token verify P50 173.15→127.65 μs；12-layer checkpoint commit 1099.24→473.48 μs；单层 PLE history compact 3624.30→14.72 μs。完整 PD 吞吐从上一 TileLang 版本2440.93→2474.65 tok/s（+1.38%），仍低于禁用 RecoverSSM 的2483.85 tok/s（−0.37%）。硬件结果来自集成分支，算子时长存在重叠；compact 结果限 PLE 路径，不能外推 GDN convolution。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 22548,
    "fullTitle": "[Performance][A3] Add TileLang RecoverSSM verify, commit and PLE compact operators",
    "sourceRevision": "0c465ae0407a10b200e5d2dbb13f9650316b711e",
    "evidenceRefs": [
      {
        "section": "How was this patch tested? · end-to-end PD",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22548",
        "excerpt": "RecoverSSM disabled: 2483.85 tok/s, TPOT 19.7203 ms; previous TileLang: 2440.93, 20.4722; four-token TileLang: 2474.65, 20.0422.",
        "kind": "原文数据摘要"
      },
      {
        "section": "Per-operator performance on Ascend A3",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22548",
        "excerpt": "GDN verify 173.15→127.65 μs; 12-layer checkpoint commit 1099.24→473.48 μs; one-layer PLE compact 3624.30→14.72 μs.",
        "kind": "原文数据摘要"
      },
      {
        "section": "Per-operator performance on Ascend A3",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22548",
        "excerpt": "Kernel durations can overlap other device work; the end-to-end throughput comparison above measures the net result.",
        "kind": "原文摘录"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "verify P50 173.15→127.65 μs；checkpoint commit 1099.24→473.48 μs；PLE compact 3624.30→14.72 μs。完整PD：2440.93→2474.65 tok/s（+1.38%）；禁用RecoverSSM为2483.85 tok/s。",
      "conditions": "A3 Qwen集成（main 536f084cc + #22045 8b42aa478及PD/精度适配）；DP2/TP0、c62、15 active rows/16-row graph、MTP3、prefix caching；每组五个decode steps。",
      "limits": "集成版硬件实验；算子时长可能重叠；PLE单层compact不可外推GDN convolution。端到端吞吐仍低于RecoverSSM disabled 0.37%。"
    }
  },
  "paper:Windowed-MTP": {
    "kind": "paper",
    "title": "Windowed-MTP",
    "href": "https://arxiv.org/abs/2607.21535v2",
    "summary": "原生 MTP 的有界历史注意力。",
    "problem": "百万 token 历史下，原生 MTP 的全上下文注意力可能比轻量 Hybrid target 的验证更昂贵。",
    "method": "草稿只读取近期窗口及 attention sink，目标仍使用完整上下文；紧凑环形 KV 进一步回收草稿侧物理存储，而不仅减少注意力读。",
    "outcome": "1M上下文，单GPU SGLang相对原生MTP的acceptance-free每轮速率为1.28–1.44×，即耗时约降低21.9–30.6%；各自最佳深度下TPOT 1.18–1.41×。ring回收总KV 7.7–11.1%，Qwen-35B单B200可容纳5→6个1M请求。滑窗已合入，ring未上游。",
    "locator": "arXiv v2 · §§4–6、Table 5、Fig.4、Appendix A",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Alagappan Valliappan"
    ],
    "fullTitle": "Windowed-MTP: Removing the Full-Context Draft-KV Tax at Million-Token Context",
    "review": {
      "result": "1M、单GPU，摘要每轮速率1.28–1.44×（约21.9–30.6%耗时降低）；各自最优深度下TPOT 1.18–1.41×；ring回收总KV 7.7–11.1%，Qwen-35B单B200容纳5→6个1M请求。",
      "conditions": "SGLang 0.5.12.post1+patch，三种GDN/Mamba2混合模型；Table 5：B1、niah_multiquery_enum、各自最佳深度。",
      "limits": "匹配接受长度才可把每轮加速等同TPOT收益；滑窗与ring分别改变读集合及实际容量；ring当前未上游。"
    },
    "evidenceRefs": [
      {
        "section": "Abstract / §4",
        "sourceUrl": "https://arxiv.org/html/2607.21535v2",
        "excerpt": "1M context下相对原生MTP的acceptance-free每轮速率比1.28–1.44×，即同口径耗时约下降21.9–30.6%；目标仍完整上下文。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§6 Table 5",
        "sourceUrl": "https://arxiv.org/html/2607.21535v2",
        "excerpt": "1M、B=1，三个模型各自最佳深度：native→windowed TPOT为5.47→3.89、6.09→5.15、7.42→5.34 ms；比值1.41/1.18/1.39。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§6 Fig.4 / Appendix A",
        "sourceUrl": "https://arxiv.org/html/2607.21535v2",
        "excerpt": "draft pool占总KV 7.7–11.1%；紧凑ring使Qwen-35B在单B200最优可行内存设置下由5→6个1M并发。",
        "kind": "原文数据摘要"
      },
      {
        "section": "Appendix A, Engine and flags",
        "sourceUrl": "https://arxiv.org/html/2607.21535v2",
        "excerpt": "SGLang 0.5.12.post1 (3489ce04)+patch；windowing已由#32673合入，ring buffer尚未上游。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "百万 token 历史的混合模型原生 MTP。",
      "impact": "草稿完整注意力在每步重复扫描历史，成本可接近目标。",
      "designs": [
        {
          "title": "Draft-only window",
          "mechanism": "只读近期窗口与 sink，目标仍完整验证"
        },
        {
          "title": "Compact ring",
          "mechanism": "重用草稿槽位将逻辑工作集缩减转化为物理容量。"
        }
      ],
      "engineering": "论文附录 A：滑窗已通过 SGLang #32673 合入，紧凑 ring buffer 尚未上游；该实现依赖 Triton draft backend。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法、强基线与实现附录"
    }
  },
  "paper:DLite": {
    "kind": "paper",
    "title": "DLite",
    "href": "https://arxiv.org/abs/2610.23787",
    "summary": "从目标特征构造历史无关草稿。",
    "problem": "Agent 长历史不断引入外部观测，传统草稿独立历史 KV 增长且接受率可能下降。",
    "method": "以目标模型局部上下文特征替代独立历史 KV，训练局部并行预测器与轻量顺序头；利用目标已经编码的历史信息预测。",
    "outcome": "Qwen3-4B、H800、AgentLongBench、块 7，DFlash / DSpark / DLite 接受长度 1.14 / 1.84 / 2.51，相对 AR 0.95× / 1.45× / 2.07×（Table 3）。结构和训练同时变化；同训练条件的无历史、128/512 窗口对照更适合归因历史接口。",
    "locator": "Table 3",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Jiaming Xu",
      "Hanzhen Wang",
      "Tianlang Zhao",
      "Jiewen Xiao",
      "Chengze Yuan",
      "Jiayi Pan",
      "Yongkang Zhou",
      "Jiancai Ye",
      "Yu Wang",
      "Guohao Dai"
    ],
    "fullTitle": "DLite: History-free Speculative Decoding for Agentic AI",
    "review": {
      "result": "DFlash / DSpark / DLite 接受长度 1.14 / 1.84 / 2.51，相对 AR 0.95× / 1.45× / 2.07×（Table 3）。",
      "conditions": "Qwen3-4B、H800、AgentLongBench、块7。",
      "limits": "结构与训练同时变化；同训练条件的无历史、128/512窗口对照更适合归因历史接口。"
    },
    "evidenceRefs": [
      {
        "section": "Table 3 · AgentLongBench, Qwen3-4B",
        "sourceUrl": "https://arxiv.org/html/2610.23787v1",
        "excerpt": "在块长 7、H800 下，DFlash / DSpark / DLite 的接受长度分别为 1.14 / 1.84 / 2.51，相对 AR 加速为 0.95× / 1.45× / 2.07×。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "Agent 多轮交互累积长历史。",
      "impact": "独立草稿历史缓存及注意力访问增加，预测收益下降。",
      "designs": [
        {
          "title": "目标特征接口",
          "mechanism": "利用目标已编码的历史替代独立草稿 KV"
        },
        {
          "title": "局部草稿",
          "mechanism": "并行预测配合轻量顺序头。"
        }
      ],
      "engineering": "需要匹配目标特征与训练草稿；不能将独立缓存消除推广到任意 drafter。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法与实验表"
    }
  },
  "paper:AgentSpec": {
    "kind": "paper",
    "title": "AgentSpec",
    "href": "https://aclanthology.org/2026.emnlp-main.585/",
    "summary": "面向 Agent 批处理的结构隔离草稿与动态预算。",
    "problem": "多 Agent 批推理中轨迹片段之间的重复性不同，跨语义段匹配及统一草稿长度可能造成大量无效候选。",
    "method": "按应用工作流语义片段隔离检索缓存，依据 Agent-level redundancy 为各请求分配草稿长度，使共享预算集中到可复用的延续。",
    "outcome": "Qwen3-8B 代码 Agent 消融：仅结构隔离、仅冗余分配、联合机制分别为1.25、1.10、1.30× AR 整体输出率。MiMo-7B USACO 任务 AR/MTP/AgentSpec 约2572/1875/3319 tok/s；指标为整段任务速率，不是 SLO goodput。",
    "locator": "Table 3",
    "venue": "EMNLP 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Xin Wang",
      "Ziming Miao",
      "Yi Zhu",
      "Hui Shen",
      "Zhongwei Wan",
      "Fan Yang",
      "Mi Zhang"
    ],
    "fullTitle": "AgentSpec: Speculative Decoding for Batch Inference of LLM Agents",
    "review": {
      "result": "结构隔离、冗余分配、联合机制分别1.25/1.10/1.30× AR；MiMo-7B AR/MTP/AgentSpec约2572/1875/3319 tok/s。",
      "conditions": "Qwen3-8B代码Agent消融；MiMo-7B USACO任务。",
      "limits": "整段任务速率，非SLO goodput。"
    },
    "evidenceRefs": [
      {
        "section": "Table 3",
        "sourceUrl": "https://aclanthology.org/2026.emnlp-main.585/",
        "excerpt": "Qwen3-8B 代码 Agent 消融：仅结构隔离、仅冗余分配、联合机制分别为1.25、1.10、1.30× AR 整体输出率。MiMo-7B USACO 任务 AR/MTP/AgentSpec 约2572/1875/3319 tok/s；指标为整段任务速率，不是 SLO goodput。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://aclanthology.org/2026.emnlp-main.585/",
        "excerpt": "按 Agent 工作流结构隔离草稿检索，并根据冗余度分配预算；实现于 vLLM，在五类工作负载、四个模型族上评估。摘要不支持逐项复核 Table 3 的既有数字。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "多 Agent 的批推理，工作流片段具有异质重复性。",
      "impact": "跨片段检索与统一长度使候选预算浪费。",
      "designs": [
        {
          "title": "语义片段隔离",
          "mechanism": "按应用工作流组织检索缓存"
        },
        {
          "title": "冗余感知分配",
          "mechanism": "按 Agent 层级重复性调整草稿长度。"
        }
      ],
      "engineering": "适合可识别工作流片段且存在重复的应用；普通对话与低重复任务需独立评价。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "paper:AsymSpec": {
    "kind": "paper",
    "title": "AsymSpec",
    "href": "https://aclanthology.org/2026.emnlp-main.2311/",
    "summary": "上下文不对称推测解码。",
    "problem": "Agent 历史长且持续变化，较大验证模型的完整上下文访问昂贵。",
    "method": "轻量草稿读取完整输入，目标验证器读取压缩上下文；用 contrastive δ-fusion 与 divergence-aware gate 融合输出。",
    "outcome": "作者报告平均保留约90%完整上下文准确率，独立文本能力评测吞吐1.3–1.7×、计算成本为0.2–0.3×。目标参照分布已改变，是质量—效率折中，不是相对原完整目标的严格无损加速。",
    "locator": "EMNLP 2026 · Abstract",
    "venue": "EMNLP 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Sheng Liang",
      "Yongyue Zhang",
      "Nathanael Brian",
      "Hang Lv",
      "Hao Wang",
      "Chen Zhang",
      "Yong Liu"
    ],
    "fullTitle": "AsymSpec: Context-Asymmetric Speculative Decoding for Agentic LLMs",
    "review": {
      "result": "平均保留约90%完整上下文准确率；独立文本评测吞吐1.3–1.7×、计算成本0.2–0.3×。",
      "conditions": "完整上下文为质量参照；文本能力评测。",
      "limits": "目标参照分布改变，属质量—效率折中，非严格无损加速。"
    },
    "evidenceRefs": [
      {
        "section": "EMNLP 2026 · Abstract",
        "sourceUrl": "https://aclanthology.org/2026.emnlp-main.2311/",
        "excerpt": "作者报告平均保留约90%完整上下文准确率，独立文本能力评测吞吐1.3–1.7×、计算成本为0.2–0.3×。目标参照分布已改变，是质量—效率折中，不是相对原完整目标的严格无损加速。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://aclanthology.org/2026.emnlp-main.2311/",
        "excerpt": "将草稿与目标模型的上下文非对称处理；四项能力和两个端到端基准评估，平均保留约 90% 全上下文准确率，独立文本生成吞吐为 1.3–1.7×，计算量为 0.2–0.3×。不等同于无损投机。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "Agent 长历史中目标模型的全上下文验证。",
      "impact": "目标历史访问成本高，直接裁剪可能损失任务能力。",
      "designs": [
        {
          "title": "非对称上下文",
          "mechanism": "轻量草稿读完整历史，目标读取压缩历史"
        },
        {
          "title": "分布融合",
          "mechanism": "使用 contrastive δ-fusion 与 divergence-aware gate。"
        }
      ],
      "engineering": "工程上是质量—效率折中；不能作为原完整目标的无损推测替代。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "paper:REST": {
    "kind": "paper",
    "title": "REST",
    "href": "https://aclanthology.org/2024.naacl-long.88/",
    "summary": "从文本匹配与检索生成草稿。",
    "problem": "额外神经草稿的前向及权重驻留可能抵消推测收益，而代码和文本存在可检索的重复延续。",
    "method": "从检索库匹配当前后缀，组织候选延续为 trie，由目标模型验证有效路径，无需神经草稿。",
    "outcome": "单 A6000、HumanEval one-shot greedy，CodeLlama-7B 为11.82 ms/token，对照辅助模型推测15.90；13B 为19.53 对19.39，未获益。扩大检索库可提高进度但增加存储与查询耗时。",
    "locator": "原始论文 · 方法与评测",
    "venue": "NAACL 2024",
    "readDepth": "论文机制与实验",
    "authors": [
      "Zhenyu He",
      "Zexuan Zhong",
      "Tianle Cai",
      "Jason D. Lee",
      "Di He"
    ],
    "fullTitle": "REST: Retrieval-Based Speculative Decoding",
    "review": {
      "result": "CodeLlama-7B 11.82 ms/token，对照辅助模型投机15.90；13B 19.53对19.39，未获益。",
      "conditions": "单A6000、HumanEval one-shot greedy。",
      "limits": "扩大检索库可能提高进度，同时增加存储及查询耗时。"
    },
    "evidenceRefs": [
      {
        "section": "原始论文 · 方法与评测",
        "sourceUrl": "https://aclanthology.org/2024.naacl-long.88/",
        "excerpt": "单 A6000、HumanEval one-shot greedy，CodeLlama-7B 为11.82 ms/token，对照辅助模型推测15.90；13B 为19.53 对19.39，未获益。扩大检索库可提高进度但增加存储与查询耗时。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://aclanthology.org/2024.naacl-long.88/",
        "excerpt": "基于检索生成候选，无需额外草稿模型训练；代码及文本生成的 7B/13B 模型单请求评估报告 1.62–2.36× 加速。既有逐模型时延表未在本次摘要复核中重新核验。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "代码及具有可检索重复片段的生成任务。",
      "impact": "额外草稿模型权重与串行前向可能抵消加速。",
      "designs": [
        {
          "title": "后缀检索",
          "mechanism": "从已有文本库匹配候选延续"
        },
        {
          "title": "Trie 验证",
          "mechanism": "共享重复前缀，由目标验证路径。"
        }
      ],
      "engineering": "适合重复性高且检索开销可控的场景；需计入索引空间与查询成本。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "paper:MagicDec": {
    "kind": "paper",
    "title": "MagicDec",
    "href": "https://proceedings.iclr.cc/paper_files/paper/2025/hash/13f972adf12bdf886583d48cd528002f-Abstract-Conference.html",
    "summary": "使用低成本草稿 KV 支撑长上下文推测。",
    "problem": "长上下文下目标 KV 读取昂贵，但独立草稿若也反复访问完整历史，推测开销会随之增长。",
    "method": "使用稀疏草稿 KV 降低候选生成的历史访问，同时保持完整目标验证；扫描上下文长度和 batch size，分析不同操作区间。",
    "outcome": "Llama-3.1-8B、8×A100、PG-19、greedy，Fig.6 展示较长上下文可使稀疏 KV 自推测重新获得收益。固定生成长度及调优 lookahead 的结果不能直接给出其他设备的并发阈值。",
    "locator": "§§3–5.1、Fig. 6",
    "venue": "ICLR 2025",
    "readDepth": "论文机制与实验",
    "authors": [
      "Ranajoy Sadhukhan",
      "Jian Chen",
      "Zhuoming Chen",
      "Vashisth Tiwari",
      "Ruihang Lai",
      "Jinyuan Shi",
      "Ian En-Hsu Yen",
      "Avner May",
      "Tianqi Chen",
      "Beidi Chen"
    ],
    "fullTitle": "MagicDec: Breaking the Latency-Throughput Tradeoff for Long Context Generation with Speculative Decoding",
    "review": {
      "result": "较长上下文可使稀疏KV自推测重新获益（Fig.6）。",
      "conditions": "Llama-3.1-8B、8×A100、PG-19、greedy；固定生成长度、调优lookahead。",
      "limits": "不能直接得到其他设备的并发阈值。"
    },
    "evidenceRefs": [
      {
        "section": "§§3–5.1、Fig. 6",
        "sourceUrl": "https://proceedings.iclr.cc/paper_files/paper/2025/hash/13f972adf12bdf886583d48cd528002f-Abstract-Conference.html",
        "excerpt": "Llama-3.1-8B、8×A100、PG-19、greedy，Fig.6 展示较长上下文可使稀疏 KV 自推测重新获得收益。固定生成长度及调优 lookahead 的结果不能直接给出其他设备的并发阈值。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://proceedings.iclr.cc/paper_files/paper/2025/hash/13f972adf12bdf886583d48cd528002f-Abstract-Conference.html",
        "excerpt": "利用稀疏草稿 KV 降低长上下文投机成本；Llama-3.1-8B、中长序列、batch 32–256 报告最高 2.51× 加速。不能推广到任意上下文或批量。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "长上下文、大批服务中的草稿与目标 KV 访问。",
      "impact": "完整草稿 KV 随历史增长，可能抵消额外有效输出。",
      "designs": [
        {
          "title": "稀疏草稿 KV",
          "mechanism": "减少草稿侧历史访问，目标保持完整验证"
        },
        {
          "title": "操作区间",
          "mechanism": "扫描 batch 与 context，比较投机的收益边界。"
        }
      ],
      "engineering": "可用于选择长上下文草稿策略；设备和目标后端不同需重新确定成本曲线。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "paper:LongSpec": {
    "kind": "paper",
    "title": "LongSpec",
    "href": "https://aclanthology.org/2026.acl-long.83/",
    "summary": "有界草稿 KV 与位置/验证处理。",
    "problem": "长历史下额外草稿自注意力缓存与候选共享历史验证增加内存访问。",
    "method": "使用常量大小草稿 KV、缓解训练/推理位置失配的新位置索引，以及合并共享前缀计算和树注意力的 attention aggregation。",
    "outcome": "五个长上下文理解数据集相对强 Flash Attention 基线最高3.26×；QwQ 四个数学推理任务墙钟时长缩短至约1/2.34。三个机制同时改变，不能全部归因于草稿 KV 窗口。",
    "locator": "ACL 2026 · Abstract、§3、Appendix C",
    "venue": "ACL 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Penghui Yang",
      "Cunxiao Du",
      "Fengzhuo Zhang",
      "Haonan Wang",
      "Tianyu Pang",
      "Chao Du",
      "Bo An"
    ],
    "fullTitle": "LongSpec: Long-Context Lossless Speculative Decoding with Efficient Drafting and Verification",
    "review": {
      "result": "相对强Flash Attention基线最高3.26×；QwQ墙钟时长约为1/2.34。",
      "conditions": "五个长上下文理解数据集；QwQ四个数学推理任务。",
      "limits": "三个机制同时变化，不能全部归因草稿KV窗口。"
    },
    "evidenceRefs": [
      {
        "section": "ACL 2026 · Abstract、§3、Appendix C",
        "sourceUrl": "https://aclanthology.org/2026.acl-long.83/",
        "excerpt": "五个长上下文理解数据集相对强 Flash Attention 基线最高3.26×；QwQ 四个数学推理任务墙钟时长缩短至约1/2.34。三个机制同时改变，不能全部归因于草稿 KV 窗口。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://aclanthology.org/2026.acl-long.83/",
        "excerpt": "通过长上下文专门设计，在五个任务中相对 Flash Attention 强基线报告最高 3.26× 加速；QwQ 四个数学任务报告 2.34× 墙钟加速。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "长历史和长输出任务。",
      "impact": "草稿缓存、位置分布失配及树验证共享历史访问均增加成本。",
      "designs": [
        {
          "title": "有界草稿缓存",
          "mechanism": "限制草稿侧历史状态"
        },
        {
          "title": "位置索引",
          "mechanism": "缓解训练与推理位置差异"
        },
        {
          "title": "Attention aggregation",
          "mechanism": "聚合共享前缀与树注意力计算。"
        }
      ],
      "engineering": "需要对应草稿训练、位置编码和验证 kernel；三个机制的贡献需分离。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "vllm#63245": {
    "kind": "pr",
    "title": "vLLM #63245 · EAGLE-3 draft-only context window",
    "href": "https://github.com/vllm-project/vllm/pull/63245",
    "status": "开放",
    "summary": "目标保留完整上下文，草稿注意力只看最后 N 个 token。",
    "problem": "EAGLE-3 在长上下文中候选接受长度可能大幅下降，完整草稿历史还增加注意力开销。",
    "method": "增加 draft_context_window，只限制草稿 attention 范围；按 window 拆分 attention group，保留完整 target 上下文和现有 KV 规格。",
    "outcome": "单 A40、Llama-3.1-8B、K3 greedy batch1、每长度6 prompts：32K AL1.06→2.14、16→34 tok/s（window2048）。未默认开启，草稿 KV 仍是 full spec，不能声称等比例节省显存。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 63245,
    "fullTitle": "[Spec Decode] Add draft_context_window for EAGLE-3 drafters",
    "sourceRevision": "b954f968ae909c82b8a4d237fd2b112a0ec63dec",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/63245",
        "excerpt": "Adds `draft_context_window` for EAGLE-3: the drafter attends to its last N tokens, with no checkpoint edit. Same field name as #61261 (DFlash, DSpark). Supersedes #53827.",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/63245",
        "excerpt": "Llama-3.1-8B-Instruct with nebius/EAGLE3-Llama-3.1-8B-Instruct, K=3, greedy, batch 1, one A40, 6 prompts per length.",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/63245",
        "excerpt": "Draft layers keep a full KV spec and stay in the target's KV group. SlidingWindowSpec would save 3 percent of KV but make 33 groups. Other drafters raise at load. Both runners' attention groups now split on sliding windo…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation · acceptance length by context",
        "excerpt": "A40、Llama-3.1-8B-Instruct EAGLE3 K3 greedy B1：8K/16K/32K原AL1.68/1.05/1.06，window2048后2.12/2.18/2.14；32K 16→34 tok/s。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/63245",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 A40；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "32K AL1.06→2.14、16→34 tok/s（window2048）。",
      "conditions": "单A40、Llama-3.1-8B、K3 greedy、batch1、每长度6 prompts。",
      "limits": "未默认开启；草稿KV仍是full spec，不能推断等比例省显存。"
    }
  },
  "vllm#64109": {
    "kind": "pr",
    "title": "vLLM #64109 · DFlash/DSpark 草稿 KV 仅保留必要尾部",
    "href": "https://github.com/vllm-project/vllm/pull/64109",
    "status": "已合并",
    "summary": "按实际消费窗口和 in-flight margin 分配块。",
    "problem": "DFlash/DSpark 草稿的 SWA KV 只在目标尾部使用，但通用 sliding-window manager 为整个 prefill chunk 预留块。",
    "method": "DFlashSlidingWindowManager 按窗口加 in-flight margin 计算尾部块需求及 admission reservation；prefix hit 只要求随后真正消费的草稿块。",
    "outcome": "GB300、Qwen3.8-27B BF16 DSpark K7、window2048，旧实现版本测 KV capacity 1256723→1390712（+10.7%）。24GiB cap 下实测吞吐、抢占、命中率无显著变化；分组/页填充不变，后续 rebase 未重跑 GPU。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 64109,
    "fullTitle": "[Core][Spec Decode] Back only the tail of DFlash/DSpark sliding-window drafter KV",
    "mergedAt": "2026-11-17T18:08:51Z",
    "sourceRevision": "af5bac91c21b9f5daf0afc3ada99e2c590ac597c",
    "evidenceRefs": [
      {
        "section": "Purpose",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/64109",
        "excerpt": "A DFlash or DSpark drafter's sliding-window layers are managed by the plain `SlidingWindowManager`, like a target SWA layer:",
        "kind": "原文摘录"
      },
      {
        "section": "Changes",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/64109",
        "excerpt": "Since #61452, allocation policy lives on the KV cache manager as a frozen `Params` dataclass, and a layer returns `Manager.layer_config(spec, **params)`. This PR follows that design.",
        "kind": "原文摘录"
      },
      {
        "section": "Test Plan",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/64109",
        "excerpt": "pytest tests/v1/core/test_single_type_kv_cache_manager.py -k dflash",
        "kind": "原文摘录"
      },
      {
        "section": "Test Result",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/64109",
        "excerpt": "- After the shared-hook and load change: `tests/v1/core` plus `tests/v1/kv_connector/unit/offloading_connector` on CPU: 1961 passed, 4 failed. Those 4 also fail without the change: the engine-starting `test_reset_prefix_…",
        "kind": "原文摘录"
      },
      {
        "section": "Test Result · GPU A/B on rack4",
        "excerpt": "GB300旧版，每组3次：0.9 util KV token 1256723→1390712；24GiB固定cap为164602→182151，均+10.7%；固定cap probe峰值11请求、prefix hit 0.4535不变、吞吐/抢占无显著变化；最新registry修改CPU 1351通过，未重跑GPU。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/64109",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 GB300；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "KV capacity 1256723→1390712（+10.7%）；24GiB cap下吞吐、抢占、命中率无显著变化。",
      "conditions": "GB300、Qwen3.8-27B BF16 DSpark K7、window2048；旧实现版本。",
      "limits": "分组/页填充不变；后续rebase未重跑GPU。"
    }
  },
  "vllm#61589": {
    "kind": "pr",
    "title": "vLLM #61589 · Lookahead block hash",
    "href": "https://github.com/vllm-project/vllm/pull/61589",
    "status": "已合并",
    "summary": "缓存身份包含下一个 token，避免 EAGLE/MTP 命中时丢弃最后一块。",
    "problem": "EAGLE/EAGLE3/MTP 的块末草稿 KV 依赖下一 token，旧 prefix hit 必须丢弃最后匹配块以免错复用。",
    "method": "将 lookahead token 纳入 block hash 和 KV event，仅在匹配时复用草稿 KV；多模块 MTP 根据模块数处理 lookahead。",
    "outcome": "Qwen3.5-2B MTP1重复1367-token prompt：命中544→1088，与无spec一致。单GB200 Qwen3.6-27B MTP4 prefix_repetition命中率72.7→85.0%，请求吞吐9.09→12.43 req/s，mean TTFT404→318ms；GSM8K0.4359不变。1256 CPU测试通过。仅本地APC；hash格式扩展存在CPU代价。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 61589,
    "fullTitle": "[Core][Spec Decode] Lookahead block hashes for EAGLE prefix caching",
    "mergedAt": "2026-10-26T06:26:45Z",
    "sourceRevision": "9cc08bfe366e8ad3ac9fe7d53a64dd3847041a38",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/61589",
        "excerpt": "Part 1 of 2 split from vllm-project/vllm#50897 (implements vllm-project/vllm#50438): **lookahead block hashes** for the local prefix cache. EAGLE, EAGLE3 and MTP drafters write the draft KV at a block's last position fro…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/61589",
        "excerpt": "Hash format CPU cost: one `request_block_hasher` call over a whole prompt, SHA-256, one pinned GB200 Grace core, median of 15 alternating-order rounds of 5 calls. Token IDs are random, and the prompt length is aligned + …",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/61589",
        "excerpt": "**Enablement.** `get_num_hash_lookahead_tokens` (`v1/core/kv_cache_utils.py`) returns `L = num_prefill_lookahead_tokens` (1, or k for multi-module MTP with k modules) when `use_eagle_block_drop()`, `not disable_lookahead…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation · local prefix cache",
        "excerpt": "Qwen3.5-2B+MTP1, unit544, 1367-token prompt重复两次：无spec 1088，旧MTP 544，lookahead 1088。另一个GB200 Qwen3.6-27B MTP4 prefix_repetition：命中率72.7→85.0%，9.09→12.43 req/s，mean TTFT404→318ms，GSM8K0.4359不变。1256 CPU测试通过；哈希有成本。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/61589",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 GB200；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "重复prompt命中544→1088；独立Qwen3.6-27B prefix_repetition命中率72.7→85.0%，请求吞吐9.09→12.43 req/s，mean TTFT404→318ms；1256 CPU测试通过。",
      "conditions": "单GB200；命中边界Qwen3.5-2B MTP1/unit544/1367-token prompt；吞吐Qwen3.6-27B MTP4 prefix_repetition。",
      "limits": "仅本地APC，connector仍用旧格式；哈希成本随block size/文本及多模态变化，不能把命中收益当作纯decode收益。"
    }
  },
  "vllm#62769": {
    "kind": "pr",
    "title": "vLLM #62769 · 统一 TP rank 的自适应验证决策",
    "href": "https://github.com/vllm-project/vllm/pull/62769",
    "status": "已合并",
    "summary": "由 rank0 广播预算与逐请求容量。",
    "problem": "DSpark AV 的 host budget 与 device capacities 若来自不同 TP rank 的局部置信度，可能产生不一致 token 布局及 collective hang。",
    "method": "rank0 先广播总 draft budget，裁剪步再广播逐请求 capacities，然后统一构造 cu_num_logits/query_start_loc。",
    "outcome": "真实TP2/4测试验证budget与各请求边界一致。31通过/7跳过，真实rank测试10/10。作者ROCm serving对照c1/c16/c64吞吐变化+0.9/+0.1/−0.1%；trimmed step无重叠时最坏额外约64–68μs。修复正确性，未证明稳定加速。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 62769,
    "fullTitle": "[Bugfix][Spec Decode] Synchronize adaptive DSpark decisions across TP ranks",
    "mergedAt": "2026-11-11T01:58:43Z",
    "sourceRevision": "bfb1abb204e9b19526ee499da198913bb399dadf",
    "evidenceRefs": [
      {
        "section": "Changes vs #56831",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/62769",
        "excerpt": "- **Test updates for current main.** #56888 renamed `async_copy_to_gpu` to `async_tensor_h2d`; the old monkeypatch no longer resolved, giving 12 failures, and `cpu.yaml` runs `-x`. #58466 made `reallocate_drafts` also re…",
        "kind": "原文摘录"
      },
      {
        "section": "Test Plan",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/62769",
        "excerpt": "- `pytest tests/v1/spec_decode/test_adaptive_verification.py`, plus `mypy` / `ruff` via the pre-commit pins.",
        "kind": "原文摘录"
      },
      {
        "section": "Test Result",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/62769",
        "excerpt": "| `broadcast_object(budget)`: every step that has drafts, host only | 6.7 us (7.5) | 7.9 us (8.2) |",
        "kind": "原文摘录"
      },
      {
        "section": "Test Result · TP layout and serving",
        "excerpt": "真实TP2/4 gloo测试涵盖预算tie、等总量不同请求边界和64随机step；真实rank测试10/10，31 passed/7 skipped。ROCm实验c1/c16/c64输出+0.9/+0.1/−0.1%，约64–68μs为trimmed step无重叠最坏额外成本。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/62769",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 CUDA；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "多rank测试10/10；31 passed/7 skipped。c1/c16/c64输出变化+0.9/+0.1/−0.1%；trimmed step无重叠最坏额外约64–68μs。",
      "conditions": "Qwen3-4B+DSpark K7、V2 runner、ROCM_ATTN；TP2/4 gloo布局回归及真实通信测试。",
      "limits": "正确性修复，吞吐基本持平；同步代价与平台、拓扑和重叠有关，不等同专家负载均衡。"
    }
  },
  "vllm-ascend#20242": {
    "kind": "pr",
    "title": "vLLM-Ascend #20242 · MC2 专家分发屏蔽图 padding",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/20242",
    "status": "已合并",
    "summary": "在图重放前刷新有效行，阻止虚假行制造热点。",
    "problem": "FULL decode graph padding 行使用相同输入，MC2 将其集中路由至同一 rank，成为每层 MoE straggler。",
    "method": "图 replay 前在 runner 刷新 is_padding，MC2 将其与原 SP/DP mask 合并；draft 路径同步维护有效行。",
    "outcome": "48层 Kimi-K3 W4A8、TP16/EP16、DSpark K7，c1 TPOT92.5→83.9ms，c9 108.5→106.1，c16 无 padding 基本不变。慢 rank GMM491→353 μs；AllGather/AllToAll、A2/310P、多节点未验证。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 20242,
    "fullTitle": "[BugFix][MoE] Mask graph padding rows in Ascend MC2 dispatch",
    "mergedAt": "2026-11-13T09:44:25Z",
    "sourceRevision": "dad8f38c4a03a5e3688a3730aab59155316a4858",
    "evidenceRefs": [
      {
        "section": "What this PR does / why we need it?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/20242",
        "excerpt": "In FULL decode graphs every step is padded up to a captured size. The padding rows all carry the same input, so they route to the same experts, and in MC2 those experts sit on one rank. That rank becomes the straggler of…",
        "kind": "原文摘录"
      },
      {
        "section": "How was this patch tested?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/20242",
        "excerpt": "| 1 | 8 of 16 | 92.5 ms | 83.9 ms | **-9.3%** |",
        "kind": "原文摘录"
      },
      {
        "section": "Testing",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/20242",
        "excerpt": "- vLLM main: https://github.com/vllm-project/vllm/commit/24420b7a341af37a9bc3186e6fc6062512e0aa58",
        "kind": "原文摘录"
      },
      {
        "section": "How was this patch tested? · padding ablation",
        "excerpt": "48层Kimi-K3 W4A8、TP16/EP16 K7：c1 8/16 padding TPOT92.5→83.9ms；c9 8/80 padding 108.5→106.1ms；c16 0/128 padding 113.1→113.3ms；最慢rank GMM491→353μs。未验证A2/310P、AllGather/AllToAll及多节点。",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/20242",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "c1 TPOT92.5→83.9ms，c9 108.5→106.1，c16基本不变；慢rank GMM491→353 μs。",
      "conditions": "48层Kimi-K3 W4A8、TP16/EP16、DSpark K7；c16无padding。",
      "limits": "AllGather/AllToAll、A2/310P、多节点未验证。"
    }
  },
  "vllm#70191": {
    "kind": "pr",
    "title": "vLLM #70191 · DP 同步后填充 DSpark 验证预算",
    "href": "https://github.com/vllm-project/vllm/pull/70191",
    "status": "开放",
    "summary": "在已选择 FULL graph 的容量内接纳更多既有草稿。",
    "problem": "DP 同步后选择的 FULL graph 容量可能高于 DSpark 预分配验证预算，已有候选被过度裁剪。",
    "method": "在保留原 dispatch graph descriptor 与 DP padded shape 的条件下，对符合要求的 rank 重新填充已调度草稿，受图容量及 sampler 上限约束。",
    "outcome": "两节点各8×H20 的 P/D：DeepSeek-V4.1-Flash-1017 c128 shared-prefix 输出+1.71%、P99 TPOT−16.27%；GLM-5.3-Flash 输出+11.8%、mean TPOT−10.4%。后者 P99 变化在基线波动内；不新增候选，也非通用动态 EP。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 70191,
    "fullTitle": "[Perf][Spec Decode] Refill DSpark verification budget after DP sync",
    "sourceRevision": "9a0c8b1c6e0c605523faaee777d30cffd0e4d574",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70191",
        "excerpt": "In disaggregated Prefill/Decode serving, Decode often combines data and expert parallelism (DEP), FULL_DECODE_ONLY CUDA Graphs, and DSpark speculative decoding. This PR lets DSpark verify more draft tokens per step by us…",
        "kind": "原文摘录"
      },
      {
        "section": "Method and results",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70191",
        "excerpt": "SGLang `bench_serving` sent a generated shared-prefix workload through the same round-robin Rust P/D router. Each window used an 8,192-token shared prefix, a 64-token suffix, 128 concurrent requests, 640 requests, and 1,…",
        "kind": "原文摘录"
      },
      {
        "section": "Method and results",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70191",
        "excerpt": "| Mean TPOT (ms) | 10.70 | 9.59 | −10.4% |",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70191",
        "excerpt": "Adaptive verification selects a local budget before DP synchronization. A rank can then run in a larger FULL graph while still verifying only the drafts admitted by its original budget. This change revisits the budget be…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation · Method and results",
        "excerpt": "DeepSeek-V4.1-Flash-1017 P/D两次窗口平均9528.11→9690.91 tok/s，P99 TPOT31.64→26.49ms；GLM-5.3-Flash 2668→2983 tok/s，mean TPOT10.70→9.59ms；GLM P99变化在基线波动内。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70191",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 CUDA；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "DeepSeek-V4.1-Flash-1017输出+1.71%、P99 TPOT−16.27%；GLM-5.3-Flash输出+11.8%、mean TPOT−10.4%。",
      "conditions": "两节点各8×H20的P/D；DeepSeek实验c128 shared-prefix。",
      "limits": "GLM P99变化在基线波动内；不新增候选，非通用动态EP。"
    }
  },
  "vllm#70653": {
    "kind": "pr",
    "title": "vLLM #70653 · DFlash2 跨 TP 候选分数归约",
    "href": "https://github.com/vllm-project/vllm/pull/70653",
    "status": "开放",
    "summary": "在选择候选前聚合条件分数，避免 rank 近似平局分歧。",
    "problem": "DFlash2 候选条件分数的 TP 局部舍入可能改变接近并列的选择，导致不同 rank 的 token 与 KV 位置分歧。",
    "method": "在 gather candidate IDs 后对完整条件分数做一次 TP AllReduce；所有 rank 基于同一 logits 走候选链，概率 verifier 缓存对应行。",
    "outcome": "2×RTX PRO 5000 Blackwell、TP2，448题重放中13个分歧 proposal step、1个 KV split 降为0；greedy 小样本吞吐1116.3→1115.1 tok/s。概率模式需一致使用归约 logits，额外通信不可忽略。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 70653,
    "fullTitle": "[Bugfix][Spec Decode] All-reduce DFlash2 candidate scores before draft selection",
    "sourceRevision": "09853991c136b4f99b7625891c855fc175bfea3b",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70653",
        "excerpt": "DFlash2 can propose different draft tokens on different tensor-parallel ranks when local rounding changes a near tie. Sum the full conditional candidate scores across TP ranks before draft selection so each rank verifies…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70653",
        "excerpt": "**Test hardware.** The DFlash2 end-to-end tests, the 448-question GSM8K replay, and the 96-question GSM8K benchmarks all ran on **two NVIDIA RTX PRO 5000 Blackwell GPUs (72 GB of VRAM per GPU)** with `tensor_parallel_siz…",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70653",
        "excerpt": "Each rank already has the gathered candidate IDs in the same order. The selector can still produce different transition scores locally. Once two ranks choose different predecessors, each reads a different row for the nex…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation · TP2 benchmark",
        "excerpt": "2×RTX PRO 5000 Blackwell：greedy T0 1116.3→1115.1 tok/s、84/96准确率不变；T0.7 1054.6→1094.9 tok/s、229/288→241/288。12项相关回归通过；正确性修复不等于稳定随机吞吐提升。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70653",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 待核验",
      "basis": "原始 PR 属于 vllm-project/vllm；尚无独立确认的 Ascend 支持证据。"
    },
    "review": {
      "result": "448题重放中13个分歧proposal step、1个KV split降为0；greedy小样本吞吐1116.3→1115.1 tok/s。",
      "conditions": "2×RTX PRO 5000 Blackwell、TP2。",
      "limits": "概率模式需一致使用归约logits；额外通信不可忽略。"
    }
  },
  "paper:EAGLE-3": {
    "kind": "paper",
    "title": "EAGLE-3",
    "href": "https://proceedings.neurips.cc/paper_files/paper/2025/hash/c7b5a35ea98b62512a869c19ea7b03cb-Abstract-Conference.html",
    "summary": "多层特征融合与训练时测试。",
    "problem": "草稿预测目标下一层特征的约束及训练时真实特征与推理时预测特征的差异，限制 token 对齐。",
    "method": "解除特征预测约束，直接训练 token 预测；融合目标多层特征，并在训练时使用草稿自身中间表示（training-time test）。",
    "outcome": "Llama-3.1-8B-Instruct、MT-Bench，EAGLE-2 每轮平均输出4.05，解除约束5.37，多层融合6.13（原文接受长度）。需要匹配训练数据与目标特征；不等同于消除逐步草稿成本。",
    "locator": "§§3–4",
    "venue": "NeurIPS 2025",
    "readDepth": "论文机制与实验",
    "authors": [
      "Yuhui Li",
      "Fangyun Wei",
      "Chao Zhang",
      "Hongyang Zhang"
    ],
    "fullTitle": "EAGLE-3: Scaling up Inference Acceleration of Large Language Models via Training-Time Test",
    "review": {
      "result": "EAGLE-2每轮平均输出4.05，解除约束5.37，多层融合6.13（原文接受长度）。",
      "conditions": "Llama-3.1-8B-Instruct、MT-Bench。",
      "limits": "需匹配训练数据与目标特征；逐步草稿成本未被消除。"
    },
    "evidenceRefs": [
      {
        "section": "§§3–4",
        "sourceUrl": "https://proceedings.neurips.cc/paper_files/paper/2025/hash/c7b5a35ea98b62512a869c19ea7b03cb-Abstract-Conference.html",
        "excerpt": "Llama-3.1-8B-Instruct、MT-Bench，EAGLE-2 每轮平均输出4.05，解除约束5.37，多层融合6.13（原文接受长度）。需要匹配训练数据与目标特征；不等同于消除逐步草稿成本。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://proceedings.neurips.cc/paper_files/paper/2025/hash/c7b5a35ea98b62512a869c19ea7b03cb-Abstract-Conference.html",
        "excerpt": "官方 NeurIPS 2025 摘要报告最高 6.5× 加速、约 1.4× EAGLE-2；SGLang batch 64 场景报告 1.38× 吞吐，摘要该句未独立列明对照配置。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "目标特征辅助的自回归草稿训练与推理。",
      "impact": "特征拟合限制 token 预测，训练与自回归推理输入不一致。",
      "designs": [
        {
          "title": "直接 token 预测",
          "mechanism": "解除上一代特征预测约束"
        },
        {
          "title": "多层融合",
          "mechanism": "为草稿提供不同深度的目标表示"
        },
        {
          "title": "Training-time test",
          "mechanism": "训练时使用自身预测表示。"
        }
      ],
      "engineering": "需匹配目标 checkpoint、草稿权重和特征接口；逐步草稿仍有依赖。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "paper:DFlash": {
    "kind": "paper",
    "title": "DFlash",
    "href": "https://arxiv.org/abs/2602.06036v2",
    "summary": "单次草稿主干并行生成候选块。",
    "problem": "自回归草稿每增加一个候选需一次串行主干前向，限制推测深度。",
    "method": "以目标隐藏特征为条件训练块扩散草稿，在共享主干的一次前向中并行预测多个位置，由目标模型验证。",
    "outcome": "论文报告超过6× AR、最高2.5× EAGLE-3加速比；Table 9在Qwen3-4B固定5层、块8下，GSM8K逐层KV注入相对仅输入融合τ3.5→4.2、2.9×→3.3× AR。训练、特征与执行同时影响收益。",
    "locator": "arXiv v2 · §§3.2、4.1–4.2、5.3–5.5、Table 9、Appendix A.3–A.4",
    "venue": "ICML 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Jian Chen",
      "Yesheng Liang",
      "Zhijian Liu"
    ],
    "fullTitle": "DFlash: Block Diffusion for Flash Speculative Decoding",
    "review": {
      "result": "摘要报告特定模型/任务超过6× AR、最高2.5× EAGLE-3加速比；Table 9固定5层块8，GSM8K input fusion 2.9×→KV injection 3.3×，τ3.5→4.2。",
      "conditions": "Qwen3-4B Table 9，5层草稿、块8；主实验跨模型/任务，serving与长历史见§5.3–5.4。",
      "limits": "训练、目标特征及并行块共同影响收益；默认4K训练草稿在8K–32K接受退化，不能把全部收益归于块并行。"
    },
    "evidenceRefs": [
      {
        "section": "§4.1–4.2 / Appendix A.3",
        "sourceUrl": "https://arxiv.org/html/2602.06036v2",
        "excerpt": "块扩散一次产生候选；融合目标多层特征，投影到每个草稿层的K/V缓存，而非仅在输入融合。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5.5.5 Table 9",
        "sourceUrl": "https://arxiv.org/html/2602.06036v2",
        "excerpt": "Qwen3-4B、5层草稿、块8；GSM8K DFlash input fusion τ3.5/2.9×，KV injection τ4.2/3.3×。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5.3–5.4",
        "sourceUrl": "https://arxiv.org/html/2602.06036v2",
        "excerpt": "论文分别分析 serving 并发及长上下文；训练长度与推理长度不匹配影响接受。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "目标模型辅助的块并行草稿。",
      "impact": "AR 草稿每增加一枚候选增加串行前向；长草稿的条件质量也受限制。",
      "designs": [
        {
          "title": "并行块",
          "mechanism": "在一次前向中预测多个 mask 位置"
        },
        {
          "title": "逐层 KV 注入",
          "mechanism": "将融合目标特征投影到各草稿层 KV 并复用"
        },
        {
          "title": "训练",
          "mechanism": "按块扩散预测任务训练草稿以匹配推理。"
        }
      ],
      "engineering": "论文 §5.3 和附录 A.4 有 serving 评测；需匹配目标特征、草稿 checkpoint 与块宽，DFlash2 不等于原 DFlash。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法、训练与消融实验"
    }
  },
  "vllm-ascend#22473": {
    "kind": "pr",
    "title": "vLLM-Ascend #22473 · FA3 路径跳过 CPU 长度同步",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/22473",
    "status": "已合并",
    "summary": "使用设备侧拒绝修正后的长度。",
    "problem": "Step5 MTP 等草稿实际可直接消费设备 sequence lengths，却被仅支持 DSpark 的 fast-path 条件挡住，产生 D2H 和主线程 wait。",
    "method": "检查实际 speculator.attn_groups，只有所有已初始化组均使用 FA3 才同时跳过 token-count snapshot 和事件等待；保留混合组及 PP override。",
    "outcome": "单节点 Step5 decode-only 16K输入/1K输出，draft 至下一 target 的 profile 间隔2.264525→0.057296 ms；120 CPU UT 通过。指标为阶段间空泡，不是整轮 TPOT。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 22473,
    "fullTitle": "[Performance] Skip CPU length synchronization for FA3",
    "mergedAt": "2026-11-20T06:37:48Z",
    "sourceRevision": "fb489a9b2a65c07a8c81cbd50991b23c88afeac7",
    "evidenceRefs": [
      {
        "section": "What this PR does / why we need it?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22473",
        "excerpt": "Skip the CPU token-count copy and synchronization when all initialized draft attention groups use FA3, which consumes rejection-corrected sequence lengths directly on the device.",
        "kind": "原文摘录"
      },
      {
        "section": "How was this patch tested?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22473",
        "excerpt": "| Baseline | 2.264525 ms |",
        "kind": "原文摘录"
      },
      {
        "section": "How was this patch tested?",
        "excerpt": "单节点Step5 decode-only，16K/1K；120 CPU UT通过；作者profile中draft到下一target的gap由2.264525→0.057296ms（−2.207ms），非整轮TPOT。",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22473",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "draft至下一target的profile间隔2.264525→0.057296 ms；120 CPU UT通过。",
      "conditions": "单节点Step5 decode-only、16K输入/1K输出；草稿attention groups使用FA3。",
      "limits": "指标是阶段间空泡，不是整轮TPOT。"
    }
  },
  "paper:Weights That Stay": {
    "kind": "paper",
    "title": "Weights That Stay",
    "href": "https://arxiv.org/abs/2611.00506v1",
    "summary": "降低草稿精化阶段的权重访问与执行成本。",
    "problem": "半自回归草稿的顺序精化反复执行输出投影，即使主干已并行，权重搬运仍可能处于关键路径。",
    "method": "将反复访问的投影权重分片驻留于片上，在连续预测步骤中复用，并通过融合减少发射及中间读写。",
    "outcome": "作者§5.2/5.3报告SGLang client throughput Qwen3-4B最高+12.3%、8B +8.6%，H100 B1 Markov walk最高11.6×（不同分母）。融合与驻留分开消融；大词表部分驻留、INT8提议概率和寄存器溢出影响收益；公开集成补丁依赖非公开fork。",
    "locator": "§§5.2–5.7；作者 dspark-markov-walk README",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Xinwei Qiang",
      "Ziyi Xu",
      "Zaifeng Pan",
      "Chang Chen",
      "Yufei Ding"
    ],
    "fullTitle": "Weights That Stay: On-Chip Megakernels for Serial Heads in Speculative Decoding",
    "review": {
      "result": "Qwen3-4B/8B client throughput最高+12.3%/+8.6%；H100 B1 Markov walk最高11.6×。",
      "conditions": "SGLang集成；§5.2/5.3；融合与驻留分别消融。",
      "limits": "两个指标分母不同；大词表部分驻留、INT8概率与寄存器溢出影响收益；补丁依赖非公开fork。"
    },
    "evidenceRefs": [
      {
        "section": "§§5.2–5.7；作者 dspark-markov-walk README",
        "sourceUrl": "https://arxiv.org/abs/2611.00506v1",
        "excerpt": "作者§5.2/5.3报告SGLang client throughput Qwen3-4B最高+12.3%、8B +8.6%，H100 B1 Markov walk最高11.6×（不同分母）。融合与驻留分开消融；大词表部分驻留、INT8提议概率和寄存器溢出影响收益；公开集成补丁依赖非公开fork。",
        "kind": "已有解读摘要"
      },
      {
        "section": "§2.2 / Eqs.(1–4)",
        "excerpt": "固定V×r投影在每步复用，依赖只由小状态传递；低batch算术强度约2B/p。",
        "sourceUrl": "https://arxiv.org/html/2611.00506v1",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5.3–5.4 / Fig.10–12",
        "excerpt": "H100 B1 V152k最长walk最高11.6×；同为INT8的融合消融使拟合每步成本改善1.49×，驻留再改善2.53×。248k词表仍需约41MB/step，B1为4.4×。",
        "sourceUrl": "https://arxiv.org/html/2611.00506v1",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "半自回归草稿的顺序输出头。",
      "impact": "相邻位置重复读取投影权重，串行 head 可能暴露在关键路径。",
      "designs": [
        {
          "title": "片上驻留",
          "mechanism": "分片保留反复使用的权重"
        },
        {
          "title": "融合执行",
          "mechanism": "跨预测步骤复用数据，减少发射与中间读写。"
        },
        {
          "title": "跨CTA状态推进",
          "mechanism": "固定CTA词表行所有权，在kernel内完成全局token选择和状态交换；融合本身不等同于驻留。"
        }
      ],
      "engineering": "依赖片上容量、词表布局和硬件；已有 CUDA/SGLang 实验不等同 Ascend 实现。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法与实验消融章节"
    }
  },
  "vllm#68701": {
    "kind": "pr",
    "title": "vLLM #68701 · Kimi GQA DSpark 专用草稿路径",
    "href": "https://github.com/vllm-project/vllm/pull/68701",
    "status": "已合并",
    "summary": "草稿 751→463 μs，整步 8.39→8.12 ms。",
    "problem": "Kimi-K3.1 GQA SWA DSpark 草稿仍走通用执行路径，而 MLA preview 已有 latency-specialized drafter。",
    "method": "将 Qwen3DSparkModel 接入专用草稿执行器，在 decode_backend=latency_specialized 下复用专用实现。",
    "outcome": "8×B300 TP8+DCP8、K4 batch1，draft751→463 μs（−38%），整步8.39→8.12 ms（−3.2%）；target verify 约7.2ms。局部加速受阶段占比约束，普通配置不变。GPU kernel归类（有重叠）：GEMM277→164μs、Markov146→45、LM Head47→47；6个prompt吞吐差异在噪声范围。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 68701,
    "fullTitle": "[Kimi K3.1][Specialized decode] Serve GQA DSpark drafts on the specialized drafter",
    "mergedAt": "2026-11-19T20:21:44Z",
    "sourceRevision": "b2cac033ac1c2de10e9736113bd0dac399dc3c78",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68701",
        "excerpt": "Builds Kimi-K3.1's GQA sliding-window DSpark draft ([`Inferact/Kimi-K3.1-Pro-DSpark`](https://huggingface.co/Inferact/Kimi-K3.1-Pro-DSpark), a `Qwen3DSparkModel`) on the specialized decode's drafter under `decode_backend…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68701",
        "excerpt": "| TP8 + DCP8 | stock | 751 µs | 7244 µs | 8391 µs | 3.49 | 325.7 |",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68701",
        "excerpt": "- The draft attention stays on the stock FLASH_ATTN sliding-window path (~70 µs of the step); the preview drafter's folded MLA attention does not apply to GQA.",
        "kind": "原文摘录"
      },
      {
        "section": "Validation · TP8+DCP8 rows",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68701",
        "excerpt": "8×B300、batch1/K4：stock/PR draft751/463 μs，target7244/7271 μs，整步8391/8123 μs，单流325.7/330.7 tok/s。",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 B300；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "draft751→463 μs（−38%），整步8.39→8.12 ms（−3.2%）；target verify约7.2ms；GEMM277→164、Markov146→45、LM Head47→47 μs；6个prompt吞吐差异在噪声内。",
      "conditions": "8×B300 TP8+DCP8、K4、batch1；kernel归类存在重叠。",
      "limits": "局部收益受关键路径占比约束；普通配置不变。"
    }
  },
  "vllm-ascend#20254": {
    "kind": "pr",
    "title": "vLLM-Ascend #20254 · 拒绝采样 ACL Graph 回放",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/20254",
    "status": "开放",
    "summary": "固定 launch shape 并将多个采样 kernel 一次回放。",
    "problem": "910B MRV2 rejection sampling 的四个 Triton dispatch 串行触发 host 固定开销，设备执行本身仅约110–170 μs。",
    "method": "将模型固定 launch shapes 编译期常量化，将 block stats、拒绝、resample 与 finalize 捕获至专用 ACL Graph，保留 device RNG。",
    "outcome": "910B TP8 DSpark K5 profile，host1.98→0.53ms；150请求、c6 serving 输出174.95→181.60 tok/s，mean TPOT29.58→28.94ms。未固定逐请求 seed，接受率波动；ITL未明显改善。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 20254,
    "fullTitle": "[Performance] replay rejection sampling kernels from one ACL graph",
    "sourceRevision": "7ae7a4bceed10e900841865a162a75e931396003",
    "evidenceRefs": [
      {
        "section": "What this PR does / why we need it?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/20254",
        "excerpt": "side takes only ~110-170 us while the Python/host side costs ~1.98 ms per",
        "kind": "原文摘录"
      },
      {
        "section": "End-to-end serving benchmark (150 requests, 7.5 M input / 52.5 K output tokens, concurrency 6, identical workload)",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/20254",
        "excerpt": "| P99 TTFT (ms) | 14055.71 | 8308.54 |",
        "kind": "原文摘录"
      },
      {
        "section": "User-facing changes",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/20254",
        "excerpt": "- None. No new configuration, no API change. Sampling results are",
        "kind": "原文摘录"
      },
      {
        "section": "Measured impact · per-call and E2E",
        "excerpt": "910B TP8 DSpark K5，host per-call约1.98→0.53ms；150请求/c6、7.5M输入/52.5K输出：174.95→181.60输出tok/s，mean TPOT29.58→28.94ms，median26.78→26.95ms；mean ITL58.66→58.78ms，AL1.96→2.01。每verify轮11.20→11.08ms。",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/20254",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "host1.98→0.53ms；serving输出174.95→181.60 tok/s，mean TPOT29.58→28.94ms。",
      "conditions": "910B TP8 DSpark K5；150请求、c6。",
      "limits": "未固定逐请求seed，接受率波动；ITL未明显改善。；AL1.96→2.01，归因宜以每verify轮11.20→11.08ms及独立profile共同判断。"
    }
  },
  "vllm-ascend#23657": {
    "kind": "pr",
    "title": "vLLM-Ascend #23657 · DSpark reduced-vocabulary 采样",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/23657",
    "status": "开放",
    "summary": "每个 Markov 步在紧凑词表中采样，最后一次映射至 target 空间。",
    "problem": "DSpark Markov 每步将32K draft vocab 扩为248320 target vocab，反复计算大量 masked logits。",
    "method": "在 reduced vocab 完成概率采样与 logits 缓存，映射选中 token，全部精化结束后一次导出 target-space verifier cache。",
    "outcome": "2×910B3 TP2/DP1/EP BF16 K7、短输入36–37/输出256、T0.7，c4 188.62→204.45 tok/s（+8.39%），c16 474.26→500.82（+5.60%），后者 P95 TPOT略升。16 slots 额外6.84MiB/rank；仅支持严格递增、从0起的映射及部分 sampler。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 23657,
    "fullTitle": "[Performance] Reduce MRV2 DSpark probabilistic sampling overhead for reduced vocabularies",
    "sourceRevision": "5e217325b41c55480c6e789eadc37c2b43adf912",
    "evidenceRefs": [
      {
        "section": "What this PR does / why we need it?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23657",
        "excerpt": "MRV2 DSpark's existing probabilistic drafting path expands reduced-vocabulary logits to the target vocabulary at every Markov step. This repeats full-vocabulary processing even though most target entries are masked.",
        "kind": "原文摘录"
      },
      {
        "section": "Manual hardware validation",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23657",
        "excerpt": "Native graph replays checked exported target-space caches bit-exactly against the dense reference. Serving checks covered temperatures 0, 0.7, 1 and 1.5. Separate decode profiles and the model benchmarks below were colle…",
        "kind": "原文摘录"
      },
      {
        "section": "Model performance",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23657",
        "excerpt": "Model: **Qwen3.6-35B-A3B with its DSpark draft**. Hardware: **2 × Ascend 910B3 (A2), 64 GiB/card**. Prefill and decode are colocated. Configuration: TP2/DP1/EP, BF16, seven draft tokens, `max_num_seqs=16`, asynchronous s…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation scope",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23657",
        "excerpt": "Hardware evidence covers A2, TP2, replicated draft caches and 16 request slots. A3/A5, PCP, xlite and larger sparse request capacities have not been benchmarked. Full remote CI and CODEOWNERS review remain required.",
        "kind": "原文摘录"
      },
      {
        "section": "Model performance · median of five runs",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23657",
        "excerpt": "2×910B3、TP2/DP1/EP、BF16 K7、T0.7：c4基线188.62→204.45 tok/s，c16 474.26→500.82 tok/s（分别+8.39%、+5.60%）。",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "c4 188.62→204.45 tok/s（+8.39%），c16 474.26→500.82（+5.60%），后者P95 TPOT略升。",
      "conditions": "2×910B3、TP2/DP1/EP、BF16 K7、输入36–37/输出256、T0.7。",
      "limits": "16 slots额外6.84MiB/rank；严格递增、从0起映射及部分sampler。"
    }
  },
  "paper:BanditSpec": {
    "kind": "paper",
    "title": "BanditSpec",
    "href": "https://proceedings.mlr.press/v267/hou25h.html",
    "summary": "在线 bandit 配置选择。",
    "problem": "不同草稿配置的收益随生成任务变化，预先选择固定配置可能无法适应在线输入。",
    "method": "将推测配置作为 bandit 动作，用实际反馈更新 UCBSpec 或 EXP3Spec 的选择策略，无需额外接受率预测头。",
    "outcome": "LLaMA3 与 Qwen2 多任务评测中，作者报告接近模拟 serving 场景的最佳超参数 oracle 吞吐；停止时间 regret 的单位是投机子程序调用次数，不是 wall-clock。仍需计入探索及资源/graph 切换成本。",
    "locator": "ICML 2025 · Abstract、stopping-time regret analysis",
    "venue": "ICML 2025",
    "readDepth": "论文机制与实验",
    "authors": [
      "Yunlong Hou",
      "Fengzhuo Zhang",
      "Cunxiao Du",
      "Xuan Zhang",
      "Jiachun Pan",
      "Tianyu Pang",
      "Chao Du",
      "Vincent Tan",
      "Zhuoran Yang"
    ],
    "fullTitle": "BanditSpec: Adaptive Speculative Decoding via Bandit Algorithms",
    "review": {
      "result": "作者报告接近模拟serving最佳超参数oracle吞吐。",
      "conditions": "LLaMA3、Qwen2，多任务。",
      "limits": "stopping-time regret单位为投机子程序调用次数而非墙钟；需计入探索、资源及graph切换成本。"
    },
    "evidenceRefs": [
      {
        "section": "ICML 2025 · Abstract、stopping-time regret analysis",
        "sourceUrl": "https://proceedings.mlr.press/v267/hou25h.html",
        "excerpt": "LLaMA3 与 Qwen2 多任务评测中，作者报告接近模拟 serving 场景的最佳超参数 oracle 吞吐；停止时间 regret 的单位是投机子程序调用次数，不是 wall-clock。仍需计入探索及资源/graph 切换成本。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://proceedings.mlr.press/v267/hou25h.html",
        "excerpt": "提出 UCBSpec 与 EXP3Spec，并分析 stopping-time regret；LLaMA3/Qwen2 的模拟真实工作负载实验接近最佳 oracle。不是对任意线上服务分布的收益保证。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "生成任务变化时动态选择推测配置。",
      "impact": "固定配置不适应随时间变化的候选收益。",
      "designs": [
        {
          "title": "Bandit 动作",
          "mechanism": "将候选配置视作可选动作"
        },
        {
          "title": "反馈更新",
          "mechanism": "UCBSpec/EXP3Spec 依据观测更新选择。"
        }
      ],
      "engineering": "适合能低成本切换的配置集合；要核算探索和状态、图切换成本。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "paper:SmartSpec": {
    "kind": "paper",
    "title": "SmartSpec",
    "href": "https://arxiv.org/abs/2406.14066v1",
    "summary": "面向 Serving goodput 的推测优化。",
    "problem": "低负载投机可以改善单请求延迟，高负载增加验证工作却可能影响服务吞吐和其他请求。",
    "method": "按当前负载估计有效输出速率，选择推测配置并允许回退普通解码，以 serving goodput 为优化目标。",
    "outcome": "v1作者报告相对无投机基线平均请求时延最高改善3.2×，不同模型、到达率与数据集结果不同。后续版本改名TurboSpec；K=0与真实AR的执行及容量差异仍需独立处理。",
    "locator": "arXiv:2406.14066v1 Abstract",
    "venue": "arXiv 2024 (v1)",
    "readDepth": "摘要核查",
    "authors": [
      "Xiaoxuan Liu",
      "Cade Daniel",
      "Langxiang Hu",
      "Woosuk Kwon",
      "Zhuohan Li",
      "Xiangxi Mo",
      "Alvin Cheung",
      "Zhijie Deng",
      "Ion Stoica",
      "Hao Zhang"
    ],
    "fullTitle": "Optimizing Speculative Decoding for Serving Large Language Models Using Goodput",
    "review": {
      "result": "相对无投机基线平均请求时延最高改善3.2×（v1）。",
      "conditions": "不同模型、到达率和数据集。",
      "limits": "后续改名TurboSpec；K=0与真实AR执行及容量差异需独立处理。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv:2406.14066v1 Abstract",
        "sourceUrl": "https://arxiv.org/abs/2406.14066v1",
        "excerpt": "v1作者报告相对无投机基线平均请求时延最高改善3.2×，不同模型、到达率与数据集结果不同。后续版本改名TurboSpec；K=0与真实AR的执行及容量差异仍需独立处理。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "sourceUrl": "https://arxiv.org/abs/2406.14066v1",
        "excerpt": "服务中逐请求选择零个或多个草稿 token；相对关闭投机的基线，摘要报告平均请求时延最高改善 3.2×。此记录锁定 v1，不混用后续版本。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "低负载交互与高负载共享批之间切换。",
      "impact": "局部 token 时延改善可能牺牲其他请求的服务收益。",
      "designs": [
        {
          "title": "Goodput 目标",
          "mechanism": "以服务有效输出评估配置"
        },
        {
          "title": "负载感知",
          "mechanism": "根据当前负载选择投机或回退。"
        }
      ],
      "engineering": "此卡为 v1 摘要；真实资源回收及当前引擎支持需单独验证。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "arXiv v1 摘要"
    }
  },
  "paper:AdaServe": {
    "kind": "paper",
    "title": "AdaServe",
    "href": "https://doi.org/10.1145/3767295.3769315",
    "summary": "面向多 SLO 的推测预算。",
    "problem": "请求有不同 TPOT SLO，统一候选预算可能使紧约束请求错过目标，最大总输出也不等于最大 goodput。",
    "method": "将异构 TPOT 目标纳入推测候选及批预算分配，按满足相应时延目标的请求输出衡量服务收益。",
    "outcome": "Llama-3.1-70B、4×A100、Llama-3.2-1B 草稿、混合 TPOT SLO，作者相对最佳所测基线最高1.9× TPOT 达标 goodput。该口径不含 TTFT 约束，不能与普通吞吐直接比较。",
    "locator": "§6、Figs.8–9",
    "venue": "EuroSys 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Zikun Li",
      "Zhuofu Chen",
      "Remi Delacourt",
      "Gabriele Oliaro",
      "Zeyu Wang",
      "Qinghan Chen",
      "Shuhuai Lin",
      "April Yang",
      "Zhihao Zhang",
      "Zhuoming Chen",
      "Yi-Hsiang Lai",
      "Xinhao Cheng",
      "Xupeng Miao",
      "Zhihao Jia"
    ],
    "fullTitle": "AdaServe: Accelerating Multi-SLO LLM Serving with SLO-Customized Speculative Decoding",
    "review": {
      "result": "相对最佳所测基线最高1.9× TPOT达标goodput。",
      "conditions": "Llama-3.1-70B、4×A100、Llama-3.2-1B草稿、混合TPOT SLO。",
      "limits": "不含TTFT约束，不可与普通吞吐直接比较。"
    },
    "evidenceRefs": [
      {
        "section": "§6、Figs.8–9",
        "sourceUrl": "https://doi.org/10.1145/3767295.3769315",
        "excerpt": "Llama-3.1-70B、4×A100、Llama-3.2-1B 草稿、混合 TPOT SLO，作者相对最佳所测基线最高1.9× TPOT 达标 goodput。该口径不含 TTFT 约束，不能与普通吞吐直接比较。",
        "kind": "已有解读摘要"
      },
      {
        "section": "预印本 §6.1 Metrics",
        "excerpt": "goodput定义为达到各自平均TPOT SLO的请求产生的tokens/s；请求比例与到达率可改变收益。",
        "sourceUrl": "https://arxiv.org/abs/2501.12162",
        "kind": "原文数据摘要"
      },
      {
        "section": "预印本 §6.2 Figs.8–11",
        "excerpt": "两模型对最佳基线goodput最高1.9×和1.7×；严格SLO比例变化时最高+30%/+64%；改变SLO尺度最高1.38×。",
        "sourceUrl": "https://arxiv.org/abs/2501.12162",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "多个请求具有不同 TPOT SLO。",
      "impact": "统一预算可能使紧时延请求不达标。",
      "designs": [
        {
          "title": "SLO 定制预算",
          "mechanism": "纳入请求时延目标分配候选"
        },
        {
          "title": "批级目标",
          "mechanism": "按达到对应 TPOT SLO 的输出评价服务。"
        }
      ],
      "engineering": "适合多 SLO 场景；需区分是否纳入 TTFT、排队和到达过程。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "arXiv预印本§6（会议版标题另列）"
    }
  },
  "paper:TableTune": {
    "kind": "paper",
    "title": "TableTune",
    "href": "https://arxiv.org/abs/2610.38968",
    "summary": "实测成本表与在线接受反馈。",
    "problem": "人工填写 batch size→K 的动态配置难以覆盖模型和后端成本变化，固定宽度在不同负载可能偏离最优。",
    "method": "在真实vLLM step中用1/65输出差分与合成0%接受率测batch×K cost，独立估计前缀生存率，在线更新并约束切换到已捕获宽度。",
    "outcome": "摘要报告H100五种草稿四种达到最佳固定K至少94%，第五种最低88%；MoE文档表最多落后18%，校准表约3%。llm-d Qwen3-32B两副本四H100高载最高比固定K3 +32%、比文档表+25%。0%接受成本画像与真实负载可能不同，非相对无投机AR。",
    "locator": "arXiv Abstract；作者 tabletune tuner/controller README",
    "venue": "arXiv 2026",
    "readDepth": "摘要与作者代码",
    "authors": [
      "Abhishek Malvankar",
      "Paul Castro",
      "Nick Mitchell",
      "Lionel Villard"
    ],
    "fullTitle": "TableTune: Measured, Self-Correcting Draft-Length Tables for Dynamic Speculative Decoding",
    "review": {
      "result": "H100五种草稿四种达到最佳固定K≥94%，第五种≥88%；MoE文档表最多落后18%、校准表约3%；高载比固定K3最高+32%、比文档表+25%。",
      "conditions": "H100；llm-d Qwen3-32B两副本四H100高载。",
      "limits": "0%接受成本画像与真实负载可能不同；非相对无投机AR。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv Abstract；作者 tabletune tuner/controller README",
        "sourceUrl": "https://arxiv.org/abs/2610.38968",
        "excerpt": "摘要报告H100五种草稿四种达到最佳固定K至少94%，第五种最低88%；MoE文档表最多落后18%，校准表约3%。llm-d Qwen3-32B两副本四H100高载最高比固定K3 +32%、比文档表+25%。0%接受成本画像与真实负载可能不同，非相对无投机AR。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract（镜像）",
        "excerpt": "在H100五种drafter中四种达到各负载最佳固定K的≥94%，第五种≥88%；MoE文档表最大损失18%，调优表≤3%；llm-d高负载相对固定K3最高+32%。比较对象仅为其他投机配置。",
        "sourceUrl": "https://searcharxiv.org/abs/2610.38968",
        "kind": "原文摘要镜像"
      }
    ],
    "paperDetail": {
      "scenario": "vLLM 动态 batch→K 表的部署标定。",
      "impact": "人工配置无法及时适配设备成本和实际接受分布。",
      "designs": [
        {
          "title": "测量成本表",
          "mechanism": "在真实 step 中对 batch 与 K 标定"
        },
        {
          "title": "在线纠偏",
          "mechanism": "估计生存率、更新映射并限制到已捕获宽度。"
        }
      ],
      "engineering": "作者代码针对 vLLM；其他平台需重测 profile 及图覆盖。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "arXiv摘要镜像复核；官方原页暂不可访问"
    }
  },
  "paper:SPEED-Bench": {
    "kind": "paper",
    "title": "SPEED-Bench",
    "href": "https://proceedings.mlr.press/v306/abramovich26a.html",
    "summary": "统一且多样化的推测解码评测。",
    "problem": "单一任务或随机合成输入的接受率可能掩盖真实生成内容、历史和负载差异。",
    "method": "分别组织语义多样性与吞吐评测任务，扫描上下文长度、批大小和推测配置，提供统一比较入口。",
    "outcome": "构建语义多样性定性 split 和跨并发吞吐 split，对接 vLLM/TensorRT-LLM。作者展示合成输入高估实际吞吐、最优 K 随 batch 改变以及词表剪枝的任务偏差；该基准用于评测，不是加速算法。",
    "locator": "ICML 2026 · Abstract、benchmark design",
    "venue": "ICML 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Talor Abramovich",
      "Maor Ashkenazi",
      "Izzy Putterman",
      "Benjamin Chislett",
      "Tiyasa Mitra",
      "Bita Darvish Rouhani",
      "Ran Zilberstein",
      "Yonatan Geifman"
    ],
    "fullTitle": "SPEED-Bench: A Unified and Diverse Benchmark for Speculative Decoding",
    "review": {
      "result": "展示合成输入高估吞吐、最优K随batch改变及词表剪枝任务偏差。",
      "conditions": "语义多样性定性split、跨并发吞吐split；vLLM/TensorRT-LLM。",
      "limits": "评测基准而非加速算法。"
    },
    "evidenceRefs": [
      {
        "section": "ICML 2026 · Abstract、benchmark design",
        "sourceUrl": "https://proceedings.mlr.press/v306/abramovich26a.html",
        "excerpt": "构建语义多样性定性 split 和跨并发吞吐 split，对接 vLLM/TensorRT-LLM。作者展示合成输入高估实际吞吐、最优 K 随 batch 改变以及词表剪枝的任务偏差；该基准用于评测，不是加速算法。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract / benchmark design",
        "sourceUrl": "https://proceedings.mlr.press/v306/abramovich26a.html",
        "excerpt": "区分定性质量/接受行为与吞吐评估，接入生产推理系统；合成工作负载可能夸大性能，草稿长度及词表裁剪需考虑。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "对不同推测方法进行可比较的任务和吞吐评测。",
      "impact": "随机输入或少量任务可能掩盖接受长度与负载差异。",
      "designs": [
        {
          "title": "语义 split",
          "mechanism": "组织多样化真实生成任务"
        },
        {
          "title": "吞吐 split",
          "mechanism": "扫描负载和配置，并连接推理框架。"
        }
      ],
      "engineering": "作为可复用评测入口，不是加速机制；跨后端应统一指标和 baseline。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议摘要"
    }
  },
  "paper:Speculative Decoding: Performance or Illusion?": {
    "kind": "paper",
    "title": "Speculative Decoding: Performance or Illusion?",
    "href": "https://arxiv.org/abs/2601.11580v2",
    "summary": "审视推测加速评价。",
    "problem": "接受率、局部解码速度和服务吞吐的口径不同，使用不匹配的基线可能夸大实际优化。",
    "method": "从性能评测视角比较推测配置及其基线，关注任务组成、执行设置与真实性能收益的关系。",
    "outcome": "Llama3.1-8B、InstructCoder、batch1，n-gram 最佳固定 K=5 约 2.1× AR，已知接受长度的 oracle 约 2.75×；Oracle_Combine 理想组合最多再获 2.2×，但依赖完美方法与接受长度预测，且忽略恢复 EAGLE 草稿 KV 的代价，不是实测可部署增益。",
    "locator": "arXiv v2 §§3–8，尤其 §8.1–8.2、Figs.10–12",
    "venue": "MLSys 2026",
    "readDepth": "原文关键章节核验",
    "authors": [
      "Xiaoxuan Liu",
      "Jiaxiang Yu",
      "Jongseok Park",
      "Ion Stoica",
      "Alvin Cheung"
    ],
    "fullTitle": "Speculative Decoding: Performance or Illusion?",
    "review": {
      "result": "n-gram最佳固定K=5约2.1× AR，已知接受长度oracle约2.75×；Oracle_Combine理想组合最多再获2.2×。",
      "conditions": "Llama3.1-8B、InstructCoder、batch1。",
      "limits": "oracle依赖完美方法及接受长度预测，忽略EAGLE草稿KV恢复代价，不是可部署实测收益。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv v2 §§3–8，尤其 §8.1–8.2、Figs.10–12",
        "sourceUrl": "https://arxiv.org/abs/2601.11580v2",
        "excerpt": "Llama3.1-8B、InstructCoder、batch1，n-gram 最佳固定 K=5 约 2.1× AR，已知接受长度的 oracle 约 2.75×；Oracle_Combine 理想组合最多再获 2.2×，但依赖完美方法与接受长度预测，且忽略恢复 EAGLE 草稿 KV 的代价，不是实测可部署增益。",
        "kind": "已有解读摘要"
      },
      {
        "section": "§8.2 Fig.12",
        "excerpt": "Oracle_Combine 每位置先知选择EAGLE或n-gram中接受跨度较长者，再使用真实接受长度作为提议长度；相对最佳固定策略最高额外2.2×。InstructCoder空间最大，GSM8K组合收益很小。",
        "sourceUrl": "https://arxiv.org/html/2601.11580v2",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "比较不同草稿及推测配置的可部署收益。",
      "impact": "不匹配基线和理想 oracle 会混淆局部接受收益与实际系统收益。",
      "designs": [
        {
          "title": "强基线",
          "mechanism": "比较任务、方法与执行配置"
        },
        {
          "title": "Oracle 对照",
          "mechanism": "以已知接受长度及理想组合估计潜在上限。"
        }
      ],
      "engineering": "Oracle 不包含所有配置切换和状态恢复成本，不能作为实际部署结果。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "§8.2及摘要复核"
    }
  },
  "vllm#65175": {
    "kind": "pr",
    "title": "vLLM #65175 · XPress 接入 acceptance estimator",
    "href": "https://github.com/vllm-project/vllm/pull/65175",
    "status": "已合并",
    "summary": "修复 AV 未获得置信输入。",
    "problem": "XPress 未向 AV estimator 写入 logits，预算读取未初始化置信度，几乎只验证第一个候选。",
    "method": "将实际采样所用的分布 logits 接入 acceptance estimator，让预算基于有效估计。",
    "outcome": "单 H100 Qwen3-8B XPress K15、SPEED-Bench greedy，修复后 c1/c8 相比 AV off 仍慢约8%，c32 起更快；c32 off/on 4468/5389 tok/s。体现估计器修复与负载收益边界的区别。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 65175,
    "fullTitle": "[Spec Decode] Support XPress + Acceptance Estimator",
    "mergedAt": "2026-11-03T12:27:11Z",
    "sourceRevision": "9132bccd77919c7ee3ac9f3bd4d709767797464e",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/65175",
        "excerpt": "Adaptive verification does nothing for XPress today. The acceptance estimator is created, but XPress never feeds it, so the AV budget reads an uninitialised confidence buffer and prunes every draft after the first. Turni…",
        "kind": "原文摘录"
      },
      {
        "section": "Performance",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/65175",
        "excerpt": "AV off is the same curve on both commits, within 1%, which is also the spread between trials. On main, AV on verifies one token per step and loses 26% to 71% of throughput. Here it costs 8% at c1 and c8, and from c32 up …",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/65175",
        "excerpt": "The existing Qwen3-8B + XPress b16 case gets an `enable_adaptive_verification` variant in `tests/v1/e2e/spec_decode/acceptance_rates/xpress/test_xpress.py`. It runs in the nightly XPress job, so no buildkite change is ne…",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/65175",
        "excerpt": "`draft_token_confidence_probs` is allocated with `torch.empty` and only written by `_maybe_predict_acceptance`. DFlash and DSpark call it, XPress did not, so the AV budget read uninitialised survivals and the estimator n…",
        "kind": "原文摘录"
      },
      {
        "section": "Performance · concurrency grid",
        "excerpt": "H100 Qwen3-8B XPress K15、greedy、SPEED-Bench throughput_1K、3次30s稳态中位数。AV off/旧AV on/修复后on：c1 408/118/375，c8 2494/812/2291，c32 4468/2227/5389，c64 4471/2856/6242，c128 4967/3665/6810 tok/s；修复仍有低载负收益。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/65175",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 H100；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "修复后c1/c8相较AV off仍慢约8%；c32起更快，c32 off/on 4468/5389 tok/s。",
      "conditions": "单H100、Qwen3-8B、XPress K15、SPEED-Bench greedy。",
      "limits": "估计器正确不等于所有负载下有净收益。"
    }
  },
  "vllm#62784": {
    "kind": "pr",
    "title": "vLLM #62784 · 无请求消费候选时跳过 drafting",
    "href": "https://github.com/vllm-project/vllm/pull/62784",
    "status": "已合并",
    "summary": "所有 DP rank 都无需草稿时令 K=0。",
    "problem": "非末 prefill chunk、即将达到 max_tokens 的请求及 P/D 纯 P 端无法消费本轮生成草稿。",
    "method": "scheduler 判断所有 DP rank 都无需草稿时令 K=0，EAGLE/MTP 保留草稿 prefill KV 同步；DFlash 仅存 context KV，跳过 query pass。",
    "outcome": "单 GB300 Qwen3-8B、64×16K prompt、1 output、chunk512，prefill-only throughput EAGLE3 +1.9%、DFlash +7.3%；chunk2048 较小。KV 同步仍需执行，不能视作普通 AR 路径。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 62784,
    "fullTitle": "[Spec Decode][MRV2] Skip drafting in steps where no request can use the drafts",
    "mergedAt": "2026-10-22T21:48:04Z",
    "sourceRevision": "7937584f2cd0458b0838f4f114a8d6fd26bfde00",
    "evidenceRefs": [
      {
        "section": "Validation · Prefill-only throughput",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/62784",
        "excerpt": "GB300, Qwen3-8B, 64×16384-token prompts, one output, chunk512: EAGLE3 33834→34473 total tok/s (+1.9%); DFlash 32367→34730 (+7.3%).",
        "kind": "原文数据摘要"
      },
      {
        "section": "Validation · 1P1D prefill throughput",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/62784",
        "excerpt": "chunk512: EAGLE3 28447→29043 (+2.1%); DFlash 28527→29524 (+3.4%).",
        "kind": "原文数据摘要"
      },
      {
        "section": "Validation · Equivalence",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/62784",
        "excerpt": "80/80 outputs equal for EAGLE3 and DFlash with VLLM_BATCH_INVARIANT=1; 1P1D and DP=2 each 40/40 outputs equal.",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 GB300、CUDA；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "prefill-only throughput EAGLE3 +1.9%、DFlash +7.3%；chunk2048收益较小。",
      "conditions": "单GB300、Qwen3-8B、64×16K prompt、1 output、chunk512。",
      "limits": "KV同步仍需执行，不等于真正AR路径。"
    }
  },
  "vllm#67291": {
    "kind": "pr",
    "title": "vLLM #67291 · context-KV-only P 取消草稿 builder",
    "href": "https://github.com/vllm-project/vllm/pull/67291",
    "status": "已合并",
    "summary": "P/D prefill 不使用草稿 attention 时不构造其 metadata/workspace。",
    "problem": "context-KV-only P 节点不执行 DFlash draft attention，却仍创建 draft metadata builders 和 FlashInfer workspace。",
    "method": "保留草稿 KV groups 与 kernel-block layout，但不创建其 builder；所有 runner 消费者跳过无 builder group，D 节点不变。",
    "outcome": "GB300 1P1D NIXL、Qwen3-8B DFlash K16、max batched tokens32768，FA target 释放4GiB workspace、KV blocks+1.9%；FlashInfer target 2GiB、+1.0%。保留交接布局；并发长提示一轮出现单条输出差异，重复未复现。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 67291,
    "fullTitle": "[Spec Decode][MRV2] Build no draft attention metadata on a context-K/V-only prefill",
    "mergedAt": "2026-11-14T06:16:51Z",
    "sourceRevision": "f7cfe4da98b071b2df7965fad5f8b02b504e85e1",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/67291",
        "excerpt": "Follow-up to #65217. With `prefill_context_kv_only`, the DFlash-family drafter on a P/D prefill instance only writes its context K/V and never runs draft attention, yet the target model runner and the drafter both create…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/67291",
        "excerpt": "- `Qwen/Qwen3-8B` + `z-lab/Qwen3-8B-DFlash-b16` (k=16), draft on FlashInfer, `--max-num-batched-tokens 32768`: each draft workspace is 32,768 tokens × 32 query heads × 128 × 16 B = 2 GiB.",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/67291",
        "excerpt": "On `main`, on a prefill instance with `prefill_context_kv_only` and a FlashInfer draft:",
        "kind": "原文摘录"
      },
      {
        "section": "Validation · P/D workspace & cache",
        "excerpt": "GB300 Qwen3-8B DFlash K16 max batched tokens32768；FLASH_ATTN target两块2GiB workspace→0，KV blocks20720→21120；FLASHINFER target一块2GiB→0，KV blocks20680→20880；32/32 greedy一致。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/67291",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 CUDA、GB300；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "FA target释放4GiB workspace、KV blocks+1.9%；FlashInfer target 2GiB、+1.0%。",
      "conditions": "GB300、1P1D NIXL、Qwen3-8B、DFlash K16、max batched tokens32768。",
      "limits": "保留交接布局；并发长提示一轮单条输出差异，重复未复现。"
    }
  },
  "vllm-ascend#22485": {
    "kind": "pr",
    "title": "vLLM-Ascend #22485 · 移除 DSpark 无消费者的 HC buffer",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/22485",
    "status": "已合并",
    "summary": "按实际状态所有权而非通用 use_eagle 判定分配。",
    "problem": "DeepSeek V4.1 以 use_eagle 通用谓词分配 HC buffer，DSpark 实际使用独立辅助特征，导致无用缓存和拷贝。",
    "method": "仅在 V4.1 HC 分配条件排除 DSpark，保留 MTP/EAGLE/DFlash 行为，并让已有无 buffer 路径处理 gather。",
    "outcome": "作者 PD 测试 P HC/rank320MiB→0、自动 KV budget17.06→17.37GiB，D TPOT12.354→12.291ms，P 基本不变。合成请求高接受率，P文本189/192匹配，严格 logprob 等价尚未确认。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 22485,
    "fullTitle": "[BugFix][Model] Skip unused DeepSeek V4.1 HC buffer for DSpark",
    "mergedAt": "2026-11-20T08:27:44Z",
    "sourceRevision": "e16e0b57bbb5a8a065338dc509411658104ccd4b",
    "evidenceRefs": [
      {
        "section": "What this PR does / why we need it?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22485",
        "excerpt": "DeepSeek V4.1 currently uses `use_eagle()` to decide whether to allocate the full HC hidden-state buffer. That predicate includes DSpark, even though DSpark consumes the selected auxiliary hidden states through its own s…",
        "kind": "原文摘录"
      },
      {
        "section": "How was this patch tested?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22485",
        "excerpt": "Two A3 nodes, 16 logical NPUs/node, DeepSeek V4.1 Flash W4A8, BF16 hidden states, DSpark K5, V2 runner. P: DP4/PCP4/TP1, eager, batch-token limit 8192. D: DP16/TP1, FULL_DECODE_ONLY, batch-token limit 168. SP disabled, a…",
        "kind": "原文摘录"
      },
      {
        "section": "How was this patch tested? · allocation and serving",
        "excerpt": "P HC/rank 320MiB→0，自动KV budget17.06→17.37GiB；D HC6.5625MiB→0，KV16.54→16.55GiB。D TPOT12.354→12.291ms，PD输出8039→8144 tok/s；P prefill2264.6→2267.4ms。14 CPU测试通过。",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/22485",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "P HC/rank320MiB→0、自动KV budget17.06→17.37GiB，D TPOT12.354→12.291ms，P基本不变。",
      "conditions": "作者PD测试；合成请求高接受率。",
      "limits": "P文本189/192匹配；严格logprob等价尚未确认。"
    }
  },
  "sglang#50966": {
    "kind": "pr",
    "title": "SGLang #50966 · steps=0 原地提交",
    "href": "https://github.com/sgl-project/sglang/pull/50966",
    "status": "开放",
    "summary": "使单 token KDA verify 避免重复读取及 fold 状态。",
    "problem": "KDA ReplaySSM 在 adaptive steps=0 时仍写 ring 并 fold，重复读写 FP32 状态，抵消高负载回退价值。",
    "method": "对满足条件的 EAGLE-family 单 token verify 原地更新 temporal，跳过 ring fold，保留 track snapshot 与 conv rollback。",
    "outcome": "B300 GLM-5.3-Flash NVFP4 TP4，batch448 普通 AR22.49ms，steps0 25.99→22.67ms；batch128 12.23→11.64ms（AR11.39）。仅覆盖特定 ReplaySSM 路径，草稿权重/KV 驻留未解决。数字来自v0.5.23 backport组合，尚未完成main端到端测量。",
    "locator": "PR description · Motivation / Modifications / Validation",
    "checkedAt": "2026-12-01",
    "repository": "sgl-project/sglang",
    "number": 50966,
    "fullTitle": "[Perf] kda-replayssm: Commit a one-token verify in place",
    "sourceRevision": "af802023ef4bda29c034fc7269a42c9dec506816",
    "evidenceRefs": [
      {
        "section": "Motivation",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/50966",
        "excerpt": "On GLM-5.3-Flash NVFP4 (TP4, B300), this made a `steps=0` step 7–16% slower than a decode step without speculative decoding at the same batch size. It removed most of the reason to fall back to `steps=0` at high load.",
        "kind": "原文摘录"
      },
      {
        "section": "Accuracy Tests",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/50966",
        "excerpt": "New GPU test `test_one_token_inplace_verify_matches_ring_fold` in `test_kda_replayssm_ring_fused.py`. It runs two layers of a one-token verify both ways (ring + fold vs. in place) and checks that outputs and `temporal` m…",
        "kind": "原文摘录"
      },
      {
        "section": "Speed Tests and Profiling",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/50966",
        "excerpt": "| 128 | 11.39 ms | 12.23 ms | 11.64 ms |",
        "kind": "原文摘录"
      },
      {
        "section": "Speed Tests and Profiling / Accuracy Tests",
        "excerpt": "B300 GLM-5.3-Flash NVFP4 TP4，AR/旧steps0/新steps0：B128 11.39/12.23/11.64ms，B256 15.83/17.62/16.05，B448 22.49/25.99/22.67。GSM8K c300 AR556/600、adaptive+change548/600，c4 90/100→93/100；55 H200 kernel测试通过。",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/50966",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 B300、H200；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "batch448 AR22.49ms，steps0 25.99→22.67ms；batch128 12.23→11.64ms（AR11.39）。",
      "conditions": "B300、GLM-5.3-Flash NVFP4 TP4；v0.5.23 backport组合。",
      "limits": "仅特定ReplaySSM路径；草稿权重/KV驻留未解决，main端到端测量未完成。"
    }
  },
  "paper:Leviathan et al.": {
    "kind": "paper",
    "title": "Fast Inference from Transformers via Speculative Decoding",
    "href": "https://proceedings.mlr.press/v202/leviathan23a.html",
    "summary": "标准精确推测采样的概率合同。",
    "problem": "目标串行采样昂贵，但草稿预测错误不能改变目标输出分布。",
    "method": "从实际草稿条件分布 q 采样，按 min(1,p/q) 接受；拒绝后从归一化正残差采样，全部接受后再从目标分布取一枚 token。",
    "outcome": "作者在 T5-XXL 上相对标准 T5X 实现报告2–3×加速；理论保证在实际条件提议分布和对应目标分布下保持采样分布，不适用于未经修正的任意动态筛选。",
    "locator": "§§2–3、Algorithm 1",
    "venue": "ICML 2023",
    "readDepth": "论文机制与实验",
    "authors": [
      "Yaniv Leviathan",
      "Matan Kalman",
      "Yossi Matias"
    ],
    "fullTitle": "Fast Inference from Transformers via Speculative Decoding",
    "review": {
      "result": "T5-XXL相对标准T5X 2–3×；理论保持目标采样分布。",
      "conditions": "T5-XXL；实际条件提议分布及对应目标分布；Algorithm 1。",
      "limits": "不适用于未经修正的任意动态筛选。"
    },
    "evidenceRefs": [
      {
        "section": "PMLR Abstract",
        "sourceUrl": "https://proceedings.mlr.press/v202/leviathan23a.html",
        "excerpt": "原论文在T5-XXL上相对标准T5X实现报告2–3×加速；近似模型产生候选，目标并行验证并保持采样分布。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "串行自回归目标采样，使用较廉价的近似模型。",
      "impact": "直接采用草稿候选会改变目标分布。",
      "designs": [
        {
          "title": "候选与验证",
          "mechanism": "从 q 生成候选，目标并行计算各位置条件概率"
        },
        {
          "title": "接受与纠正",
          "mechanism": "以 min(1,p/q) 接受，首次拒绝从正残差采样。"
        }
      ],
      "engineering": "不要求修改目标架构或训练；具体候选选择必须满足算法的实际分布前提。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "会议原文摘要"
    }
  },
  "paper:Block Verification": {
    "kind": "paper",
    "title": "Block Verification Accelerates Speculative Decoding",
    "href": "https://arxiv.org/abs/2403.10444v3",
    "summary": "利用联合块概率改进接受和修正。",
    "problem": "逐 token 拒绝规则的局部决策限制同轮输出，即使目标已计算候选块分布。",
    "method": "利用多个位置的条件概率选择接受长度并构造匹配的残差修正。",
    "outcome": "论文报告相对逐 token 验证约5–8%墙钟收益；§6.2 H100 Vicuna、γ=8 的温度0.2/0.6/1.0对照为1.66%/4.24%/6.07%，greedy退化为逐token验证。理论最优性限固定长度外循环及给定提议条件，不代表任意树或动态筛选。",
    "locator": "arXiv v3 · Algorithm 2、Theorems 1–2、§6.1–6.2、Tables 1–2",
    "venue": "ICLR 2025",
    "readDepth": "论文机制与实验",
    "authors": [
      "Ziteng Sun",
      "Uri Mendlovic",
      "Yaniv Leviathan",
      "Asaf Aharoni",
      "Ahmad Beirami",
      "Jae Hun Ro",
      "Ananda Theertha Suresh"
    ],
    "fullTitle": "Block Verification Accelerates Speculative Decoding",
    "review": {
      "result": "PALM-2 实验平均墙钟加速2.30×→2.45×（+6.49%）；Vicuna Spec-Bench 温度0.2/0.6/1.0 相对TokenV +1.66%/+4.24%/+6.07%。",
      "conditions": "PALM-2实验见§6.1；Vicuna-7B-v1.3/68M、单H100、batch1、γ=8、max generation 1024、三次平均（Table 2）。",
      "limits": "温度0退化为逐token验证；定理依赖固定块外循环及给定提议条件，非任意树或动态选择的最优证明。"
    },
    "evidenceRefs": [
      {
        "section": "§3 Algorithm 2 / §4 Theorems 1–2",
        "sourceUrl": "https://arxiv.org/html/2403.10444v3",
        "excerpt": "联合整个候选块的接受随机性；在论文固定块外循环假设下保持目标分布，并最大化期望输出长度。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§6.1 Table 1 / Fig.5",
        "sourceUrl": "https://arxiv.org/html/2403.10444v3",
        "excerpt": "PALM-2 实验的一组平均 wall-clock speedup 由2.30×升到2.45×，相对增加6.49%；更长候选不一定更快。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§6.2 Table 2",
        "sourceUrl": "https://arxiv.org/html/2403.10444v3",
        "excerpt": "H100、batch1、Vicuna-7B/68M、γ=8、三次平均；温度0.2/0.6/1.0时相对TokenV的wall-clock增益1.66%/4.24%/6.07%。温度0退化为TokenV。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "目标已计算固定长度候选块的条件分布。",
      "impact": "局部逐 token 接受决策未最大化期望输出。",
      "designs": [
        {
          "title": "联合接受",
          "mechanism": "协调不同位置的接受随机性，依据全块条件概率确定接受长度"
        },
        {
          "title": "残差纠正",
          "mechanism": "匹配联合规则构造修正分布。"
        }
      ],
      "engineering": "适合固定块、给定提议的随机采样；温度为0时退化为逐 token 验证。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法、定理与实验表"
    }
  },
  "paper:SpecInfer": {
    "kind": "paper",
    "title": "SpecInfer",
    "href": "https://arxiv.org/abs/2305.09781v4",
    "summary": "共享祖先的候选树与路径验证。",
    "problem": "单链首次不匹配后无法利用其他延续，独立多链重复前缀计算。",
    "method": "将候选合并为 token tree，按祖先关系构造 attention mask 并共享前缀；分别定义贪心与多步随机验证。",
    "outcome": "论文相对既有分布式 serving 系统报告1.5–2.8×、offloading 系统2.6–3.5×；候选共享前缀减少重复计算，仍需承担树 mask、KV 路径提交和分支验证成本。不同系统及硬件不能直接比较。",
    "locator": "Abstract、§§3–4、Algorithm 2",
    "venue": "ASPLOS 2024",
    "readDepth": "论文机制与实验",
    "authors": [
      "Xupeng Miao",
      "Gabriele Oliaro",
      "Zhihao Zhang",
      "Xinhao Cheng",
      "Zeyu Wang",
      "Zhengxin Zhang",
      "Rae Ying Yee Wong",
      "Alan Zhu",
      "Lijie Yang",
      "Xiaoxiang Shi",
      "Chunan Shi",
      "Zhuoming Chen",
      "Daiyaan Arfeen",
      "Reyna Abhyankar",
      "Zhihao Jia"
    ],
    "fullTitle": "SpecInfer: Accelerating Generative Large Language Model Serving with Tree-based Speculative Inference and Verification",
    "review": {
      "result": "相对既有分布式serving 1.5–2.8×、offloading 2.6–3.5×。",
      "conditions": "分布式与offloading系统；共享前缀树验证。",
      "limits": "仍有树mask、KV路径提交和分支验证成本；跨系统与硬件不能直接比较。"
    },
    "evidenceRefs": [
      {
        "section": "Abstract、§§3–4、Algorithm 2",
        "sourceUrl": "https://arxiv.org/abs/2305.09781v4",
        "excerpt": "论文相对既有分布式 serving 系统报告1.5–2.8×、offloading 系统2.6–3.5×；候选共享前缀减少重复计算，仍需承担树 mask、KV 路径提交和分支验证成本。不同系统及硬件不能直接比较。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "小模型候选合并为token tree，目标并行验证；相对既有系统分布式1.5–2.8×、offloading 2.6–3.5×。原文未在摘要给出逐实验硬件条件。",
        "sourceUrl": "https://arxiv.org/abs/2305.09781v4",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "多候选树在分布式生成系统中验证。",
      "impact": "单链不能覆盖其他延续，独立链重复计算前缀。",
      "designs": [
        {
          "title": "Token tree",
          "mechanism": "将共享前缀合为树"
        },
        {
          "title": "树验证",
          "mechanism": "按祖先关系构造注意力，分别处理贪心和多步随机验证。"
        }
      ],
      "engineering": "后端须支持树 mask、位置索引和接受路径 KV 提交；不能仅替换候选生成器。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要复核"
    }
  },
  "paper:Sequoia": {
    "kind": "paper",
    "title": "Sequoia",
    "href": "https://arxiv.org/abs/2402.12374v3",
    "summary": "硬件感知的树拓扑与采样验证。",
    "problem": "固定树拓扑不适应设备、验证预算与温度。",
    "method": "动态规划分配树节点，结合设备验证成本选择宽深，并设计稳健树采样与验证规则。",
    "outcome": "L40 offloading Llama2-70B 达0.56 s/token，对作者优化 offload AR 基线5.6 s/token；该量级依赖 offloading，不是常驻设备在线吞吐收益。",
    "locator": "§3、Evaluation / Offloading",
    "venue": "NeurIPS 2024",
    "readDepth": "论文机制与实验",
    "authors": [
      "Zhuoming Chen",
      "Avner May",
      "Ruslan Svirschevski",
      "Yuhsun Huang",
      "Max Ryabinin",
      "Zhihao Jia",
      "Beidi Chen"
    ],
    "fullTitle": "Sequoia: Scalable, Robust, and Hardware-aware Speculative Decoding",
    "review": {
      "result": "A100常驻Llama2-7B/13B、Vicuna-33B最高4.04×/3.73×/2.27×；L40 offload Llama2-70B 0.56 s/token，对优化offload AR 5.6 s/token。",
      "conditions": "A100三种常驻模型；L40 Llama2-70B offloading为独立配置，不能混作同一基线。",
      "limits": "依赖offloading，不是常驻设备在线吞吐收益。"
    },
    "evidenceRefs": [
      {
        "section": "§3、Evaluation / Offloading",
        "sourceUrl": "https://arxiv.org/abs/2402.12374v3",
        "excerpt": "L40 offloading Llama2-70B 达0.56 s/token，对作者优化 offload AR 基线5.6 s/token；该量级依赖 offloading，不是常驻设备在线吞吐收益。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "A100上Llama2-7B/13B、Vicuna-33B分别最高4.04×/3.73×/2.27×；L40 offload Llama2-70B 0.56 s/token，对作者优化offload AR 5.6 s/token。",
        "sourceUrl": "https://arxiv.org/abs/2402.12374v3",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "设备、验证预算、温度不同的树投机。",
      "impact": "固定树宽深未针对执行成本及采样适配。",
      "designs": [
        {
          "title": "动态规划",
          "mechanism": "在节点预算内分配树结构"
        },
        {
          "title": "硬件感知",
          "mechanism": "根据验证成本选择预算"
        },
        {
          "title": "树采样",
          "mechanism": "采用相应稳健验证规则。"
        }
      ],
      "engineering": "论文 offloading 加速依赖权重驻留条件；常驻设备 serving 需重新比较。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要复核"
    }
  },
  "paper:DForkTree": {
    "kind": "paper",
    "title": "DForkTree",
    "href": "https://arxiv.org/abs/2611.12356v1",
    "summary": "纠正块草稿分叉后的条件失配。",
    "problem": "块并行预测的边缘分数在偏离主链时不再对应实际分支前缀。",
    "method": "用目标历史 n-gram PMI 修正分叉分数，GPU 组织固定节点预算的树；专用 GDN/卷积树验证维护祖先状态。",
    "outcome": "Qwen3.5-4B/9B batch1，作者报告比DFlash最高+41.5%、DDTree +15.1%，主表块长度不同。匹配64节点/23位置消融：仅边缘分数515、完整方法554 tok/s、单权重PMI 550，分叉权重增量尚不显著。树构建免额外训练，不代表DFlash无训练。",
    "locator": "v1 §§4–5、Tables 1–2",
    "venue": "arXiv 2026",
    "readDepth": "论文机制与实验",
    "authors": [
      "Zhicheng Zheng",
      "Cheng Zhang",
      "Chenkai Tang"
    ],
    "fullTitle": "DForkTree: Accelerating Speculative Decoding with Fork-Aware Block Diffusion Draft Trees",
    "review": {
      "result": "相对DFlash最高+41.5%、DDTree +15.1%；匹配预算消融：边缘分数515、完整554、单权重PMI 550 tok/s。",
      "conditions": "Qwen3.5-4B/9B、batch1；消融64节点/23位置。",
      "limits": "主表块长度不同；分叉权重增量尚不显著；免额外训练不等于DFlash无训练。"
    },
    "evidenceRefs": [
      {
        "section": "v1 §§4–5、Tables 1–2",
        "sourceUrl": "https://arxiv.org/abs/2611.12356v1",
        "excerpt": "Qwen3.5-4B/9B batch1，作者报告比DFlash最高+41.5%、DDTree +15.1%，主表块长度不同。匹配64节点/23位置消融：仅边缘分数515、完整方法554 tok/s、单权重PMI 550，分叉权重增量尚不显著。树构建免额外训练，不代表DFlash无训练。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "离开主链后top-1准确率89%→18%；在分叉token上重跑草稿通常正确，提示条件前缀失配。",
        "sourceUrl": "https://arxiv.org/abs/2611.12356",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5 Table 2",
        "excerpt": "Qwen3.5-4B 848 prompts，64节点/23位置：marginal 515、trigram PMI单权重550、fork-aware 554 tok/s；末两者差0.7%，不单独证明fork-aware权重有稳健增益。",
        "sourceUrl": "https://arxiv.org/abs/2611.12356",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "基于块扩散的树候选。",
      "impact": "边缘预测分数无法准确表达离开主链后的条件概率。",
      "designs": [
        {
          "title": "PMI 修正",
          "mechanism": "使用目标历史 n-gram 信息调整分叉分数"
        },
        {
          "title": "GPU 树构建",
          "mechanism": "在固定节点预算下构造树"
        },
        {
          "title": "混合状态验证",
          "mechanism": "维护 GDN/卷积祖先状态。"
        }
      ],
      "engineering": "依赖目标历史、专用树验证与状态接口；边际 fork 权重收益需匹配预算比较。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要与Table 2消融"
    }
  },
  "paper:JetSpec": {
    "kind": "paper",
    "title": "JetSpec",
    "href": "https://arxiv.org/abs/2606.18394v5",
    "summary": "因果并行草稿改善树分支条件。",
    "problem": "AR 草稿有路径条件但随深度串行；块扩散草稿并行却难以获得分支条件概率。",
    "method": "在冻结目标的融合隐藏特征上训练 causal parallel draft head，使树分数贴近实际分支条件。",
    "outcome": "作者项目页 Qwen3-8B H100 greedy、节点预算256，MATH-500 9.64×、开放聊天4.58× AR；单流高预算结果，额外训练、专用引擎与在线容量均需考虑。",
    "locator": "v5 Abstract；https://jetspec-project.github.io/jetspec-web/",
    "venue": "arXiv 2026",
    "readDepth": "摘要与作者项目",
    "authors": [
      "Lanxiang Hu",
      "Zhaoxiang Feng",
      "Yulun Wu",
      "Haoran Yuan",
      "Yujie Zhao",
      "Yu-Yang Qian",
      "Bojun Wang",
      "Peng Zhao",
      "Daxin Jiang",
      "Yibo Zhu",
      "Tajana Rosing",
      "Hao Zhang"
    ],
    "fullTitle": "JetSpec: Breaking the Scaling Ceiling of Speculative Decoding with Parallel Tree Drafting",
    "review": {
      "result": "MATH-500 9.64×、开放聊天4.58× AR。",
      "conditions": "作者项目页：Qwen3-8B、H100、greedy、节点预算256。",
      "limits": "单流高预算；额外训练、专用引擎与在线容量均需考虑。"
    },
    "evidenceRefs": [
      {
        "section": "v5 Abstract；https://jetspec-project.github.io/jetspec-web/",
        "sourceUrl": "https://arxiv.org/abs/2606.18394v5",
        "excerpt": "作者项目页 Qwen3-8B H100 greedy、节点预算256，MATH-500 9.64×、开放聊天4.58× AR；单流高预算结果，额外训练、专用引擎与在线容量均需考虑。",
        "kind": "已有解读摘要"
      },
      {
        "section": "v5 Abstract",
        "excerpt": "Qwen3 dense/MoE，H100上MATH-500最高9.64×、开放对话4.58×；另有vLLM集成线上负载实验，不应把单流峰值当作线上容量。",
        "sourceUrl": "https://arxiv.org/abs/2606.18394",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "并行草稿需要构造分支条件候选。",
      "impact": "AR 路径条件与块并行效率难以兼得。",
      "designs": [
        {
          "title": "Causal parallel head",
          "mechanism": "基于冻结目标的融合特征训练分支条件预测。"
        }
      ],
      "engineering": "需要专门训练草稿与相应树执行器；作者项目的单流高预算不代表在线容量。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "v5原文摘要与作者项目"
    }
  },
  "paper:DistillSpec": {
    "kind": "paper",
    "title": "DistillSpec",
    "href": "https://proceedings.iclr.cc/paper_files/paper/2024/hash/8766fbc68e1ed1cdef712ce273e0a363-Abstract-Conference.html",
    "summary": "按草稿实际访问分布改善目标对齐。",
    "problem": "一般语言建模训练与投机草稿访问的前缀和采样分布不完全一致。",
    "method": "使用草稿 on-policy 数据蒸馏，针对任务及解码策略选择散度函数。",
    "outcome": "作者报告在标准任务中相对普通 speculative decoding 提升10–45%，覆盖 greedy 与非贪心采样。另有6–10×加速组合包含目标模型蒸馏及质量折中，不是保持同一目标的独立草稿收益。",
    "locator": "ICLR 2024 · Abstract",
    "venue": "ICLR 2024",
    "readDepth": "摘要核查",
    "authors": [
      "Yongchao Zhou",
      "Kaifeng Lyu",
      "Ankit Singh Rawat",
      "Aditya Krishna Menon",
      "Afshin Rostamizadeh",
      "Sanjiv Kumar",
      "Jean-François Kagy",
      "Rishabh Agarwal"
    ],
    "fullTitle": "DistillSpec: Improving Speculative Decoding via Knowledge Distillation",
    "review": {
      "result": "标准任务相对普通speculative decoding +10–45%；另有6–10×组合。",
      "conditions": "greedy及非贪心采样。",
      "limits": "6–10×包含目标模型蒸馏及质量折中，非保持同一目标的独立草稿收益。"
    },
    "evidenceRefs": [
      {
        "section": "ICLR 2024 · Abstract",
        "sourceUrl": "https://proceedings.iclr.cc/paper_files/paper/2024/hash/8766fbc68e1ed1cdef712ce273e0a363-Abstract-Conference.html",
        "excerpt": "作者报告在标准任务中相对普通 speculative decoding 提升10–45%，覆盖 greedy 与非贪心采样。另有6–10×加速组合包含目标模型蒸馏及质量折中，不是保持同一目标的独立草稿收益。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "on-policy蒸馏与针对任务/采样的散度选择，标准投机基线提速10–45%；6–10×是额外目标蒸馏组合，含质量折中。",
        "sourceUrl": "https://proceedings.iclr.cc/paper_files/paper/2024/hash/8766fbc68e1ed1cdef712ce273e0a363-Abstract-Conference.html",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "草稿模型蒸馏及不同采样任务。",
      "impact": "普通训练分布与实际草稿前缀、目标采样不一致。",
      "designs": [
        {
          "title": "On-policy 蒸馏",
          "mechanism": "使用草稿自身访问的数据"
        },
        {
          "title": "散度选择",
          "mechanism": "根据任务及解码策略匹配蒸馏目标。"
        }
      ],
      "engineering": "适用于可重新训练的草稿；目标也被蒸馏的组合不等于固定目标无损收益。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "ICLR正式摘要"
    }
  },
  "paper:REAL Loss": {
    "kind": "paper",
    "title": "REAL Loss",
    "href": "https://arxiv.org/abs/2611.14399",
    "summary": "直接优化实际随机采样的期望接受长度。",
    "problem": "逐位置 token loss 或代理块目标未必优化真实 propose-and-accept 前缀生存率。",
    "method": "从已接受分支的条件路径推导真实期望接受长度，使用 path weights 消除代理目标估计偏差，Rao–Blackwellization 减小方差。",
    "outcome": "固定 Qwen3.6-35B-A3B 目标与 Domino 草稿结构、推理过程，9个任务子集、5个种子的随机 serving 接受长度优于 WTV/VSD/DBLast/static LK。仅改变训练 loss；结果不等于端到端吞吐提升。",
    "locator": "arXiv · Abstract、controlled loss comparison",
    "venue": "arXiv 2026",
    "readDepth": "摘要核查",
    "authors": [
      "Yu Tian"
    ],
    "fullTitle": "REAL Loss: Optimizing Real Expected Acceptance Length for Speculative Decoding",
    "review": {
      "result": "随机serving接受长度优于WTV/VSD/DBLast/static LK。",
      "conditions": "固定Qwen3.6-35B-A3B目标、Domino草稿结构及推理过程；9任务子集、5种子，仅改变loss。",
      "limits": "接受长度改善不等于端到端吞吐提升。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv · Abstract、controlled loss comparison",
        "sourceUrl": "https://arxiv.org/abs/2611.14399",
        "excerpt": "固定 Qwen3.6-35B-A3B 目标与 Domino 草稿结构、推理过程，9个任务子集、5个种子的随机 serving 接受长度优于 WTV/VSD/DBLast/static LK。仅改变训练 loss；结果不等于端到端吞吐提升。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "代理目标在目标分布前缀上平均接受率而非实际接受分支，产生可能反转梯度方向的协方差差项；path weights无偏估计，Rao–Blackwellization减方差。固定Qwen3.6-35B-A3B/ Domino草稿、9任务子集、5种子，随机接受长度优于四基线。",
        "sourceUrl": "https://arxiv.org/abs/2611.14399",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "随机推测采样中的草稿训练。",
      "impact": "逐位置损失与真正的接受前缀期望不一致。",
      "designs": [
        {
          "title": "路径权重",
          "mechanism": "从条件接受路径构造期望长度目标"
        },
        {
          "title": "方差降低",
          "mechanism": "用 Rao–Blackwellization 改善估计。"
        }
      ],
      "engineering": "需训练目标与实际 verifier 匹配；当前对照控制草稿结构，未直接给出端到端吞吐增益。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要"
    }
  },
  "paper:NanoSpec": {
    "kind": "paper",
    "title": "NanoSpec",
    "href": "https://proceedings.mlr.press/v306/chen26fm.html",
    "summary": "利用词表局部性降低草稿输出投影成本。",
    "problem": "大词表 LM Head 投影在多步草稿中重复执行，局部候选通常只需要少量词元。",
    "method": "按上下文构造紧凑草稿词表，用异步 gather 与设备驻留状态降低选择和搬运开销。",
    "outcome": "作者报告动态词表平均缩小超过40×至不足3K，无需额外训练；draft time 平均下降51.6%，七任务相对 EAGLE-2/3 端到端1.17–1.29×。收益来自词表选择与访存实现组合；随机验证必须匹配实际草稿分布。",
    "locator": "ICML 2026 · Abstract",
    "venue": "ICML 2026",
    "readDepth": "摘要核查",
    "authors": [
      "Zhiyang Chen",
      "Daliang Xu",
      "Yinyuan Zhang",
      "Chenghua Wang",
      "Mengwei Xu",
      "Yun Ma"
    ],
    "fullTitle": "NanoSpec: Accelerating Speculative Decoding using Minimalist In-Context Vocabularies",
    "review": {
      "result": "动态词表平均缩小超过40×至不足3K；draft time平均−51.6%；七任务端到端1.17–1.29× EAGLE-2/3。",
      "conditions": "无需额外训练；七任务。",
      "limits": "词表选择与访存实现联合收益；随机验证须匹配实际草稿分布。"
    },
    "evidenceRefs": [
      {
        "section": "ICML 2026 · Abstract",
        "sourceUrl": "https://proceedings.mlr.press/v306/chen26fm.html",
        "excerpt": "作者报告动态词表平均缩小超过40×至不足3K，无需额外训练；draft time 平均下降51.6%，七任务相对 EAGLE-2/3 端到端1.17–1.29×。收益来自词表选择与访存实现组合；随机验证必须匹配实际草稿分布。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "动态词表平均缩小超过40×至<3k；异步gather及GPU驻留状态；相对EAGLE-2/3七任务端到端1.17–1.29×，平均draft time下降51.6%。",
        "sourceUrl": "https://proceedings.mlr.press/v306/chen26fm.html",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "多步草稿重复执行大词表输出投影。",
      "impact": "局部候选只需少量词元，完整投影造成冗余。",
      "designs": [
        {
          "title": "紧凑词表",
          "mechanism": "从上下文构建候选词元集合"
        },
        {
          "title": "设备执行",
          "mechanism": "异步 gather 与驻留状态减少额外访存。"
        }
      ],
      "engineering": "词表映射与实际 proposal distribution 必须一致；不同硬件实现需验证。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "ICML正式摘要"
    }
  },
  "paper:Saguaro": {
    "kind": "paper",
    "title": "Speculative Speculative Decoding (Saguaro)",
    "href": "https://proceedings.iclr.cc/paper_files/paper/2026/hash/1b96f01343ff10150e6719eb163e1536-Abstract-Conference.html",
    "summary": "预测验证结果，提前生成下一轮候选。",
    "problem": "下一轮草稿依赖当前目标验证结果，草稿内部并行并不能消除轮间依赖。",
    "method": "验证期间预测可能提交路径并提前生成下一轮草稿，命中复用，否则回退；预算限制提前计算。",
    "outcome": "作者报告相对优化推测解码基线最高2×、相对开源推理引擎普通解码最高5×；提前计算增加候选、缓存与资源竞争，不等同于同设备草稿和验证无条件重叠。",
    "locator": "官方会议摘要",
    "venue": "ICLR 2026",
    "readDepth": "摘要核查",
    "authors": [
      "Tanishq Kumar",
      "Tri Dao",
      "Avner May"
    ],
    "fullTitle": "Speculative Speculative Decoding",
    "review": {
      "result": "相对优化投机基线最高2×，相对开源引擎普通解码最高5×。",
      "conditions": "官方会议摘要；提前计算候选。",
      "limits": "候选、缓存、资源竞争增加；不等同同设备无条件重叠。"
    },
    "evidenceRefs": [
      {
        "section": "官方会议摘要",
        "sourceUrl": "https://proceedings.iclr.cc/paper_files/paper/2026/hash/1b96f01343ff10150e6719eb163e1536-Abstract-Conference.html",
        "excerpt": "作者报告相对优化推测解码基线最高2×、相对开源推理引擎普通解码最高5×；提前计算增加候选、缓存与资源竞争，不等同于同设备草稿和验证无条件重叠。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "预测验证结果并预先为各可能提交路径草拟；实际结果命中则立即复用。相对优化SD最高2×、相对开源引擎AR最高5×。",
        "sourceUrl": "https://proceedings.iclr.cc/paper_files/paper/2026/hash/1b96f01343ff10150e6719eb163e1536-Abstract-Conference.html",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "当前验证与下一轮草稿存在同请求跨轮依赖。",
      "impact": "轮内并行仍无法消除下一轮草稿等待。",
      "designs": [
        {
          "title": "提前草拟",
          "mechanism": "预测可能提交路径，在当前验证期间生成下一轮候选"
        },
        {
          "title": "命中与回退",
          "mechanism": "命中复用，否则回退并限制预算。"
        }
      ],
      "engineering": "依赖可管理的额外计算及缓存；不等同跨请求流水。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "ICLR正式摘要"
    }
  },
  "paper:WISP": {
    "kind": "paper",
    "title": "WISP",
    "href": "https://arxiv.org/abs/2601.11652v2",
    "summary": "异构端云草稿与云端验证批调度。",
    "problem": "边缘草稿和云端目标解耦后，通信、验证干扰及 SLO 成为独立成本。",
    "method": "联合动态草稿控制、验证时间估计器和 SLO-aware batching。",
    "outcome": "作者报告相对中心化服务和 SLED，系统容量分别最高2.1×、4.1×，goodput 分别最高1.94×、3.7×。这是端云网络与验证调度条件下的结果，不能当作 TP/EP collective 优化证据。",
    "locator": "arXiv v2 · Abstract；DOI 10.1145/3805653",
    "venue": "PACM/POMACS 2026 (SIGMETRICS)",
    "readDepth": "摘要核查",
    "authors": [
      "Xiangchen Li",
      "Jiakun Fan",
      "Qingyuan Wang",
      "Dimitrios Spatharakis",
      "Saeid Ghafouri",
      "Hans Vandierendonck",
      "Deepu John",
      "Bo Ji",
      "Ali R. Butt",
      "Dimitrios S. Nikolopoulos"
    ],
    "fullTitle": "WISP: Waste- and Interference-Suppressed Distributed Speculative LLM Serving at the Edge via Dynamic Drafting and SLO-Aware Batching",
    "review": {
      "result": "相对中心化服务、SLED容量最高2.1×/4.1×，goodput最高1.94×/3.7×。",
      "conditions": "端云网络及验证调度。",
      "limits": "不可作为TP/EP collective优化证据。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv v2 · Abstract；DOI 10.1145/3805653",
        "sourceUrl": "https://arxiv.org/abs/2601.11652v2",
        "excerpt": "作者报告相对中心化服务和 SLED，系统容量分别最高2.1×、4.1×，goodput 分别最高1.94×、3.7×。这是端云网络与验证调度条件下的结果，不能当作 TP/EP collective 优化证据。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "端云草稿/验证解耦，控制无效草稿时间及验证干扰；相对中心化/SLED容量最高2.1/4.1×，goodput 1.94/3.7×。",
        "sourceUrl": "https://arxiv.org/abs/2601.11652",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "边缘草稿和云端目标解耦的网络服务。",
      "impact": "跨网络传输、验证干扰及 SLO 共同影响容量。",
      "designs": [
        {
          "title": "动态草稿",
          "mechanism": "控制边缘候选"
        },
        {
          "title": "验证估计",
          "mechanism": "预测云端服务时间"
        },
        {
          "title": "SLO-aware batching",
          "mechanism": "降低批干扰。"
        }
      ],
      "engineering": "适用于端云网络架构，非 TP/EP collective 方案。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "v2原文摘要"
    }
  },
  "paper:EfficientRollout": {
    "kind": "paper",
    "title": "EfficientRollout",
    "href": "https://arxiv.org/abs/2606.18967",
    "summary": "适应持续更新的 RL policy 与长尾 rollout。",
    "problem": "训练中的 policy 不断更新，固定 drafter 会漂移；rollout 批次逐渐缩小。",
    "method": "从当前 policy 构造量化自草稿，结合 batch/length-aware toggle 与接受反馈调整长度。",
    "outcome": "v2作者报告相对加速AR rollout基线，rollout时延最高下降24.2%、RL端到端时延最高下降15.6%，最终模型质量保持。目标policy更新及active batch缩小是该场景的特点，不等于普通在线服务goodput。",
    "locator": "arXiv v2 · Abstract",
    "venue": "NeurIPS 2026（v2注明接收）",
    "readDepth": "原文摘要核验",
    "authors": [
      "Minseo Kim",
      "Minjae Lee",
      "Seunghyuk Oh",
      "Kevin Galim",
      "Donghoon Kim",
      "Coleman Hooper",
      "Harman Singh",
      "Amir Gholami",
      "Hyung Il Koo",
      "Wonjun Kang"
    ],
    "fullTitle": "EfficientRollout: System-Aware Self-Speculative Decoding for RL Rollouts",
    "review": {
      "result": "v2 rollout最高−24.2%，RL端到端最高−15.6%，最终质量保持。",
      "conditions": "相对加速AR rollout基线；RL policy变化，active batch缩小；摘要最高收益。",
      "limits": "非静态在线服务goodput；不能将rollout阶段收益直接等同训练端到端收益。"
    },
    "evidenceRefs": [
      {
        "section": "v2 Abstract",
        "excerpt": "相对accelerated AR rollout baseline，rollout latency最高降低24.2%，RL端到端降低15.6%，保持最终模型质量；v2注明NeurIPS 2026接收。",
        "sourceUrl": "https://arxiv.org/abs/2606.18967",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "RL rollout 中 policy 更新与 active batch 缩小。",
      "impact": "固定草稿可能与更新后的 policy 失配，长尾阶段最优策略改变。",
      "designs": [
        {
          "title": "量化自草稿",
          "mechanism": "从当前 policy 构造候选模型"
        },
        {
          "title": "负载与长度开关",
          "mechanism": "按 batch、输出长度及接受反馈调整投机。"
        }
      ],
      "engineering": "适用于 RL rollout；与静态在线服务的 SLO goodput 不同。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "v2原文摘要（2026-09-30）"
    }
  },
  "vllm-ascend#23324": {
    "kind": "pr",
    "title": "vLLM-Ascend #23324 · MegaTree 树形验证",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/23324",
    "status": "开放",
    "summary": "NPU 树构建、祖先 mask 与路径提交。",
    "problem": "树节点需要独立 KV slot、深度位置和合法 GDN/conv 状态。",
    "method": "DFlash2 codebook 打分、best-first 固定节点预算、祖先 mask、tree-aware Triton 递推与 KV compact；草稿和目标分别捕获 ACLGraph。",
    "outcome": "A3 Qwen3.8-27B+DFlash2 BS1 FULL_DECODE_ONLY，GSM8K 线性K15 148.37→树预算32 189.77 tok/s；MRCR 50.07→51.15，接近线性K7 51.16。当前greedy、PP/CP=1，非随机树验证证明。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 23324,
    "fullTitle": "[Feature][Spec Decode] Add Tree Speculative Decoding on Ascend",
    "sourceRevision": "8ac2b98b8ef34f56f2cacb89284777ed8210dc53",
    "evidenceRefs": [
      {
        "section": "What this PR does / why we need it?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23324",
        "excerpt": "- **Reduce decode preparation overhead.** Fuse target input preparation into one Triton launch for decode-only tree batches and use FA3 device-side attention tiling for eligible DFlash2 drafts.",
        "kind": "原文摘录"
      },
      {
        "section": "How was this patch tested?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23324",
        "excerpt": "Default configuration: Qwen3.8-27B+DFlash2 on A3, BS=1, 100 samples per dataset, FULL_DECODE_ONLY mode, max_model_len=2048",
        "kind": "原文摘录"
      },
      {
        "section": "1. Multi-Dataset Performance",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23324",
        "excerpt": "|Linear|15|/|7.89(↑29.98%)|6.04(↓20.21%)|50.56|148.37|97|",
        "kind": "原文摘录"
      },
      {
        "section": "3. Concurrency Performance",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23324",
        "excerpt": "**gsm8k** , num speculative tokens=15, tree node budget=32, TP=4",
        "kind": "原文摘录"
      },
      {
        "section": "1. Multi-Dataset Performance / tree node budget ablation",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23324",
        "excerpt": "GSM8K线性K15/树预算32：148.37/189.77 tok/s；树预算16/64为186.18/154.65。MRCR线性K7/K15/树32为51.16/50.07/51.15 tok/s。",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "GSM8K线性K15 148.37→树预算32 189.77 tok/s；MRCR 50.07→51.15，近似线性K7 51.16。",
      "conditions": "A3、Qwen3.8-27B+DFlash2、BS1、FULL_DECODE_ONLY。",
      "limits": "当前greedy、PP/CP=1；非随机树验证证明。"
    }
  },
  "vllm-ascend#23193": {
    "kind": "pr",
    "title": "vLLM-Ascend #23193 · DFlash2 anchor-first query width",
    "href": "https://github.com/vllm-project/vllm-ascend/pull/23193",
    "status": "已合并",
    "summary": "修复 packed batch 中 grouped conv 跨请求读取。",
    "problem": "anchor-first 实际K行，原实现按fill-in K+1分组，导致请求间 hidden states 混合。",
    "method": "从配置解析实际 query width 并校验冲突，保留fill-in K+1，增加跨请求隔离回归。",
    "outcome": "当前 PR 正文：vLLM v0.34.0 定向 UT 17 passed/2 skipped、广泛 CPU UT 3943 passed；vLLM c410543d 定向 UT 19 passed、广泛 CPU UT 3950 passed。A3 上既有等价修订 Qwen3-4B K7 TP1 c4 两波8/8与单请求输出一致；Qwen3.8-27B 被非投机 GDN baseline 错误阻塞。非性能优化。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm-ascend",
    "number": 23193,
    "fullTitle": "[BugFix] Fix DFlash2 grouped conv block_size for anchor-first query layout",
    "mergedAt": "2026-12-01T02:49:35Z",
    "sourceRevision": "fa568d50a2c5731ce3d5264f4b6728002c08f15f",
    "evidenceRefs": [
      {
        "section": "What this PR does / why we need it?",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23193",
        "excerpt": "Previously, DFlash2Qwen3DecoderLayer.__init__ hardcoded block_size = 1 + num_speculative_tokens for DFlashGroupedConv.",
        "kind": "原文数据摘要"
      },
      {
        "section": "How was this patch tested? · Local/remote CPU dual-baseline verification",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23193",
        "excerpt": "v0.34.0: 17 passed, 2 skipped targeted; 3943 passed broad CPU UT. c410543d: 19 passed targeted; 3950 passed broad CPU UT.",
        "kind": "原文数据摘要"
      },
      {
        "section": "How was this patch tested? · Untested boundaries",
        "sourceUrl": "https://github.com/vllm-project/vllm-ascend/pull/23193",
        "excerpt": "Qwen3.8-27B E2E was blocked by an unrelated baseline GDN kernel error",
        "kind": "原文摘录"
      }
    ],
    "platform": {
      "label": "Ascend 仓库改动",
      "basis": "原始 PR 位于 vLLM-Ascend；合入不等同于所有硬件或方法均可用。"
    },
    "review": {
      "result": "v0.34.0 定向17 passed/2 skipped、广泛3943 passed；c410543d 定向19 passed、广泛3950 passed；既有硬件8/8一致。",
      "conditions": "CPU双基线验证（36ff0823，非GitHub CI）；前一等价修订A3/CANN9.2.1、Qwen3-4B K7 TP1 c4。",
      "limits": "Qwen3.8-27B E2E受非投机GDN基线错误阻塞；fresh CI E2E在PR正文中仍待完成。修复正确性而非性能。"
    }
  },
  "vllm#70590": {
    "kind": "pr",
    "title": "vLLM #70590 · 状态化 logits processor 的投机约束验证",
    "href": "https://github.com/vllm-project/vllm/pull/70590",
    "status": "开放",
    "summary": "补充 MRV2 状态化 logits processor 的投机解码文档、示例与GPU测试。",
    "problem": "现有文档不足以解释投机时每个候选行的上下文及状态化处理器如何按已提交和临时候选更新状态；已有示例拒绝投机模式。",
    "method": "补充文档、接口 docstring、ban_after_trigger 示例及 GPU 单测，描述行级前缀条件、被 mask 的候选处理和 post_update 状态维护。并非通用 verifier 算法修改。",
    "outcome": "GB10/CUDA13：OPT-125m ngram K3，三请求无禁用词违规，GPU单测3 passed；Qwen3.6 MTP2 greedy和T0.8示例均通过。负对照说明逐候选行约束的重要性；不是对所有随机采样模式的分布证明。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 70590,
    "fullTitle": "[Doc][Spec Decode] Document stateful custom logits processors under speculative decoding",
    "sourceRevision": "ceacf9ffab0ec19df5f97445c937329fcd7e6ca8",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70590",
        "excerpt": "Documents how a stateful Model Runner V2 custom logits processor stays correct under speculative decoding",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/70590",
        "excerpt": "GPU test: 3 passed in 4.04s; OPT-125m ngram: 900 drafts, 469 accepted, no banned token in 3 requests; Qwen3.6 MTP2 greedy and temperature 0.8: OK.",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 CUDA；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "GPU测试3 passed；OPT-125m ngram K3三请求无禁用词违规；Qwen3.6 MTP2 greedy及T0.8示例均OK。",
      "conditions": "GB10/CUDA13；OPT-125m ngram K3及Qwen3.6-35B-A3B NVFP4 MTP2。",
      "limits": "文档/示例/测试改动，非通用运行时修复；非随机分布证明。"
    }
  },
  "sglang#34043": {
    "kind": "pr",
    "title": "SGLang #34043 · Radix hit 与 Hybrid short-conv 状态",
    "href": "https://github.com/sgl-project/sglang/pull/34043",
    "status": "已合并",
    "summary": "修复 DFlash/DSpark cache hit 恢复零卷积状态。",
    "problem": "Mamba tracking 被 prefill graph capture 条件错误限制，radix cache hit 恢复零 short-conv。",
    "method": "解除 speculative tracking guard，处理 capture warmup 与静态 buffer padding。",
    "outcome": "相同10.5K prompt、缓存8960，修复前fresh/resume logits差0.5–3.0且top1翻转，修复后逐步差0。选定70题SWE-bench子集不代表总体正确率。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "sgl-project/sglang",
    "number": 34043,
    "fullTitle": "[srt] Fix sconv state memory corruption on specdec",
    "mergedAt": "2026-08-09T13:42:54Z",
    "sourceRevision": "e06543e0887fdd4c56580ac16df2cdbaec8dd021",
    "evidenceRefs": [
      {
        "section": "Verification · fresh vs cache-resumed prefix",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/34043",
        "excerpt": "Byte-identical 10.5k-token prompts, cached=8960: pre-fix verify logits deviate 0.5–3.0, greedy top-1 flips; post-fix bit-identical at every step.",
        "kind": "原文数据摘要"
      },
      {
        "section": "Verification · SWE-bench subset",
        "sourceUrl": "https://github.com/sgl-project/sglang/pull/34043",
        "excerpt": "70-problem subset: DSpark reward 0.486 vs non-spec 0.471 on fixed build; pre-fix 0.257 vs 0.457.",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "Ascend 待核验",
      "basis": "原始 PR 属于 sgl-project/sglang；尚无独立确认的 Ascend 支持证据。"
    },
    "review": {
      "result": "修复前fresh/resume logits差0.5–3.0且top1翻转；修复后逐步差0。",
      "conditions": "相同10.5K prompt、缓存8960；选定70题SWE-bench子集。",
      "limits": "选定子集不代表总体正确率。"
    }
  },
  "vllm#68677": {
    "kind": "pr",
    "title": "vLLM #68677 · 长历史 width-9 验证 split-KV",
    "href": "https://github.com/vllm-project/vllm/pull/68677",
    "status": "开放",
    "summary": "按上下文选择额外 target FULL graph。",
    "problem": "固定8枚草稿加anchor的9行验证在长历史和少量Q blocks时并行度不足。",
    "method": "指定SM90/GQA额外捕获split-KV图，活跃请求KV长度上界达到2048时选择；短请求保留原图。",
    "outcome": "H100 TP1 BF16，Qwen3-4B+DFlash2 batch5、3×256+2×4096，输出768.9→1033.5 tok/s；全短+1.1%且其他复测可负收益。变量宽度不在范围。",
    "locator": "PR description · Motivation / Changes / Validation",
    "checkedAt": "2026-12-01",
    "repository": "vllm-project/vllm",
    "number": 68677,
    "fullTitle": "[Perf] Select split-KV for long-context width-9 Triton verification",
    "sourceRevision": "e814a3f8f13a94a956584f5ea66d129a76e7ed11",
    "evidenceRefs": [
      {
        "section": "Overview",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68677",
        "excerpt": "For fixed-width speculative decoding, a target can verify eight proposed tokens plus the current token in one forward pass. At this query width of nine, the Triton target currently uses 2D attention even when a long KV h…",
        "kind": "原文摘录"
      },
      {
        "section": "Validation",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68677",
        "excerpt": "H100 SXM. Python sources at `e814a3f8f13a94a956584f5ea66d129a76e7ed11` vs parent `2a55c28737f5ef7f6839509649d023d8a6151b75`; both arms used the same prebuilt native operators from the `7a59edd85` wheel. Verified the chan…",
        "kind": "原文摘录"
      },
      {
        "section": "Details",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68677",
        "excerpt": "Each extra graph shares vLLM’s normal capture, profiling and release lifecycle. The capture metadata opts the ordinary Triton launcher into width nine; masking, scratch capacity and Q-block guards still apply. Replay use…",
        "kind": "原文摘录"
      },
      {
        "section": "Claims and limitations · fixed width nine target graph",
        "excerpt": "H100 SM90 BF16 TP1，每cell四批中位数，含prefill；Qwen3-4B+DFlash2全短5×256 1830.6→1851.6 tok/s，3×256+2×4096 768.9→1033.5，3×256+2×16384 175.7→238.5；DeepSeek-R1-Distill-Llama-8B+EAGLE3混合长短+45.1%/+57.0%。2048是暂定KV cutoff，非通用阈值。",
        "sourceUrl": "https://github.com/vllm-project/vllm/pull/68677",
        "kind": "原文数据摘要"
      }
    ],
    "platform": {
      "label": "GPU/CUDA 证据 · Ascend 待核验",
      "basis": "原始 PR 正文提及 H100、B300；不构成 Ascend 支持证明。"
    },
    "review": {
      "result": "输出768.9→1033.5 tok/s；全短+1.1%且其他复测可负收益。；同模型3×256+2×16384为175.7→238.5 tok/s（+35.7%）。",
      "conditions": "H100 TP1 BF16、Qwen3-4B+DFlash2、batch5、3×256+2×4096。；含prefill的输出吞吐，每cell四批中位数。",
      "limits": "变量宽度不在范围。"
    }
  },
  "paper:ECHO": {
    "kind": "paper",
    "title": "ECHO",
    "fullTitle": "ECHO: Elastic Speculative Decoding with Sparse Gating for High-Concurrency Scenarios",
    "href": "https://proceedings.mlr.press/v306/hu26ar.html",
    "venue": "ICML 2026",
    "authors": [
      "Xinyi Hu",
      "Yuhao Shen",
      "Zhang Baolin",
      "Hengxin Zhang",
      "Jun Dai",
      "Shuang Ge",
      "Chen Lei",
      "Yue Li",
      "Mingcheng Wan"
    ],
    "summary": "面向高并发的深宽预算调度。",
    "problem": "静态树浪费验证容量，动态树的判断误差与 kernel 适配会抵消收益。",
    "method": "在 SGLang 中将批内请求组织成统一 super-tree，借助 sparse confidence gating 在深度与宽度之间动态分配预算。",
    "outcome": "作者报告含 Qwen3-235B 的评测最高 5.35× walltime 加速，相对强基线提升超过 20%；峰值不可视为任意负载的 goodput，需核查各实验配置。",
    "locator": "PMLR 306, pp.45636–45656 · Abstract",
    "readDepth": "原文摘要核验",
    "review": {
      "result": "最高5.35× walltime加速，相对强基线提升超过20%。",
      "conditions": "含Qwen3-235B；摘要口径。",
      "limits": "峰值不能视为任意负载的goodput，各实验配置仍需核查。"
    },
    "evidenceRefs": [
      {
        "section": "PMLR 306, pp.45636–45656 · Abstract",
        "sourceUrl": "https://proceedings.mlr.press/v306/hu26ar.html",
        "excerpt": "作者报告含 Qwen3-235B 的评测最高 5.35× walltime 加速，相对强基线提升超过 20%；峰值不可视为任意负载的 goodput，需核查各实验配置。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "统一super-tree按稀疏置信度在深度/宽度分配共享预算；含Qwen3-235B，多模型规模，最高5.35× walltime speedup、相对最强基线超过20%。",
        "sourceUrl": "https://proceedings.mlr.press/v306/hu26ar.html",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "高并发下共享候选树验证容量。",
      "impact": "静态树浪费预算，复杂动态树可能增加调度成本。",
      "designs": [
        {
          "title": "统一 super-tree",
          "mechanism": "组织批内请求的候选节点"
        },
        {
          "title": "Sparse confidence gating",
          "mechanism": "根据置信度在深度与宽度间分配资源。"
        }
      ],
      "engineering": "作者使用 SGLang；其他后端需支持相应树形执行布局。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "ICML正式摘要"
    }
  },
  "paper:D-cut": {
    "kind": "paper",
    "title": "D-cut",
    "fullTitle": "D-cut: Adaptive Verification Depth Pruning for Batched Speculative Decoding",
    "href": "https://arxiv.org/abs/2607.14647",
    "venue": "arXiv 2026",
    "authors": [
      "Tianyu Liu",
      "Yuhao Shen",
      "Rui Cen",
      "Junhan Shi",
      "Jiebin Zhang",
      "Guangshuo Qin",
      "Hong Liu",
      "Song Liu",
      "Guanghua Yu",
      "Jianchen Zhu"
    ],
    "summary": "跨请求分配验证深度。",
    "problem": "并行草稿能够廉价产生长候选，但高并发时接受率不同的请求争夺验证计算。",
    "method": "按置信度联合裁剪批内候选深度，结合设备和并行方式相关的成本模型确定预算。",
    "outcome": "作者报告高并发平均加速由 1.26× 至 1.65×，MoE 最高 3.0× AR；不能据此推断在 Ascend 或其他图形状下成立。",
    "locator": "arXiv abstract",
    "readDepth": "原文摘要核验",
    "review": {
      "result": "高并发平均加速1.26×→1.65×，MoE最高3.0× AR。",
      "conditions": "高并发与MoE；摘要口径。",
      "limits": "不能外推Ascend及其他graph形状。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv abstract",
        "sourceUrl": "https://arxiv.org/abs/2607.14647",
        "excerpt": "作者报告高并发平均加速由 1.26× 至 1.65×，MoE 最高 3.0× AR；不能据此推断在 Ascend 或其他图形状下成立。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "跨请求置信裁剪与部署成本模型联合；高并发平均加速1.26→1.65×，MoE最高3.0× AR；部分Dense长草稿负收益被纠正。",
        "sourceUrl": "https://arxiv.org/abs/2607.14647",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "高并发下多个请求使用并行草稿。",
      "impact": "不同前缀接受概率导致固定验证深度浪费批容量。",
      "designs": [
        {
          "title": "深度裁剪",
          "mechanism": "按置信度缩短低收益请求的验证前缀"
        },
        {
          "title": "批级代价",
          "mechanism": "用设备及并行相关成本模型共同选择预算。"
        }
      ],
      "engineering": "需确保逻辑裁剪实际减少后端工作；平台适配尚不能从摘要推定。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要"
    }
  },
  "paper:D3Tree": {
    "kind": "paper",
    "title": "D3Tree",
    "fullTitle": "D3Tree: Learning to Prune Block-Diffusion Draft Trees for Efficient Verification",
    "href": "https://arxiv.org/abs/2611.11371",
    "venue": "arXiv 2026",
    "authors": [
      "Hong Nie",
      "Zhangchi Gao",
      "Jun Yu",
      "Bo Wang",
      "Jianqing Sun",
      "Shengping Liu"
    ],
    "summary": "学习树节点生存率与 tile 对齐的批预算。",
    "problem": "块扩散的边缘概率排序不一定对应实际分支接受概率；低价值节点抢占其他请求的验证行。",
    "method": "训练轻量条件生存率预测头，沿祖先链累乘并剪出祖先闭合子树；重载时按 target GEMM tile 分配全局节点预算。",
    "outcome": "六个 VLM verifier、17 个任务，作者报告 70/72 负载配置最快；单请求 3.2–4.0× AR、64 并发 1.3–1.8× AR。属于特定训练头和模型范围，不能直接外推到通用文本 serving。",
    "locator": "arXiv abstract · conditional survival / batch budget",
    "readDepth": "原文摘要核验",
    "review": {
      "result": "70/72负载配置最快；单请求3.2–4.0× AR，64并发1.3–1.8× AR。",
      "conditions": "六个VLM verifier、17任务。",
      "limits": "特定训练头与模型范围，不直接外推通用文本serving。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv abstract · conditional survival / batch budget",
        "sourceUrl": "https://arxiv.org/abs/2611.11371",
        "excerpt": "六个 VLM verifier、17 个任务，作者报告 70/72 负载配置最快；单请求 3.2–4.0× AR、64 并发 1.3–1.8× AR。属于特定训练头和模型范围，不能直接外推到通用文本 serving。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract（镜像）",
        "excerpt": "2H+2参数条件生存率头；沿祖先链乘积阈值形成闭合子树，高载按GEMM tile对齐共享节点预算。六个VLM、17任务，70/72配置最快，c1 3.2–4.0×、c64 1.3–1.8× AR。",
        "sourceUrl": "https://arxiv.cnoctave.top/abs/2611.11371",
        "kind": "原文摘要镜像"
      }
    ],
    "paperDetail": {
      "scenario": "块扩散候选树在批内共享验证预算。",
      "impact": "边缘概率不能可靠表示分支生存率，无效节点增加设备工作。",
      "designs": [
        {
          "title": "条件生存率头",
          "mechanism": "训练轻量预测器，沿祖先链组合分数"
        },
        {
          "title": "节点剪枝",
          "mechanism": "保持祖先闭合"
        },
        {
          "title": "Tile 对齐",
          "mechanism": "按 target GEMM tile 分配全局预算。"
        }
      ],
      "engineering": "论文评测为特定 VLM 与训练头；通用文本 serving 和不同设备需独立核查。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "arXiv摘要镜像复核；官方原页暂不可访问"
    }
  },
  "paper:CAST": {
    "kind": "paper",
    "title": "CAST",
    "fullTitle": "Inference-Cost-Aware Dynamic Tree Construction for Efficient Inference in Large Language Models",
    "href": "https://proceedings.iclr.cc/paper_files/paper/2026/hash/7f9923be721e32592466d9a49c6364e1-Abstract-Conference.html",
    "venue": "ICLR 2026",
    "authors": [
      "Yinrong Hong",
      "Zhiquan Tan",
      "Kai Hu"
    ],
    "summary": "硬件与批大小感知的候选树。",
    "problem": "EAGLE 类动态树主要关注候选质量，跨设备和不同 batch 的执行成本可能不同。",
    "method": "在动态树构造中加入 GPU 配置及 batch size 的成本信息，调整树结构。",
    "outcome": "六任务、六模型中作者报告最高 5.2× 普通解码，通常较现有强方法提升 5–20%；需在目标部署重新测量成本和有效执行形状。",
    "locator": "ICLR 2026 · Abstract",
    "readDepth": "原文摘要核验",
    "review": {
      "result": "最高5.2×普通解码，通常较强方法+5–20%。",
      "conditions": "六任务、六模型。",
      "limits": "在目标部署重新测量成本和有效执行形状。"
    },
    "evidenceRefs": [
      {
        "section": "ICLR 2026 · Abstract",
        "sourceUrl": "https://proceedings.iclr.cc/paper_files/paper/2026/hash/7f9923be721e32592466d9a49c6364e1-Abstract-Conference.html",
        "excerpt": "六任务、六模型中作者报告最高 5.2× 普通解码，通常较现有强方法提升 5–20%；需在目标部署重新测量成本和有效执行形状。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "GPU配置及batch size纳入动态树；六模型六任务最高5.2× AR，相对既有方法通常提升5–20%。",
        "sourceUrl": "https://proceedings.iclr.cc/paper_files/paper/2026/hash/7f9923be721e32592466d9a49c6364e1-Abstract-Conference.html",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "动态候选树在不同 GPU 和 batch 上运行。",
      "impact": "相同候选拓扑可能对应不同物理验证成本。",
      "designs": [
        {
          "title": "成本感知树",
          "mechanism": "将 GPU 配置与 batch 大小纳入树构造决策。"
        }
      ],
      "engineering": "需在目标运行时重新标定成本及有效执行形状。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "ICLR正式摘要"
    }
  },
  "paper:MineDraft": {
    "kind": "paper",
    "title": "MineDraft",
    "fullTitle": "MineDraft: A Framework for Batch Parallel Speculative Decoding",
    "href": "https://proceedings.mlr.press/v306/tang26w.html",
    "venue": "ICML 2026",
    "authors": [
      "Zhenwei Tang",
      "Arun Verma",
      "Zijian Zhou",
      "Zhaoxuan Wu",
      "Alok Prakash",
      "Daniela Rus",
      "Bryan Kian Hsiang Low"
    ],
    "summary": "跨请求批的草稿与验证流水。",
    "problem": "同一请求的草稿与验证串行依赖使草稿耗时暴露在整轮关键路径。",
    "method": "维护两个请求批，在一批验证期间为另一批草拟；以 vLLM plugin 接入。",
    "outcome": "作者报告相较标准推测解码吞吐最高增加 75%、端到端时延最高下降 39%；须计入两批的等待、资源竞争、容量和 SLO，不等同单请求跨轮投机。",
    "locator": "PMLR 306, pp.119206–119233 · Abstract",
    "readDepth": "原文摘要核验",
    "review": {
      "result": "相对标准投机吞吐最高+75%、端到端时延最高−39%。",
      "conditions": "跨请求批草稿与验证流水；摘要口径。",
      "limits": "计入两批等待、资源竞争、容量及SLO；非同请求跨轮投机。"
    },
    "evidenceRefs": [
      {
        "section": "PMLR 306, pp.119206–119233 · Abstract",
        "sourceUrl": "https://proceedings.mlr.press/v306/tang26w.html",
        "excerpt": "作者报告相较标准推测解码吞吐最高增加 75%、端到端时延最高下降 39%；须计入两批的等待、资源竞争、容量和 SLO，不等同单请求跨轮投机。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "两独立请求批跨批draft/verify重叠；vLLM plugin实现。作者相对标准SD报告最高+75%吞吐、−39%端到端时延。",
        "sourceUrl": "https://proceedings.mlr.press/v306/tang26w.html",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "请求批可以被拆成两个独立草稿/验证批。",
      "impact": "同请求串行依赖使草稿成本直接暴露。",
      "designs": [
        {
          "title": "跨批流水",
          "mechanism": "一批执行目标验证时为另一批生成草稿。"
        }
      ],
      "engineering": "作者以 vLLM plugin 接入；需核算两批资源竞争、等待和 SLO。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "ICML正式摘要"
    }
  },
  "paper:SpecSearch": {
    "kind": "paper",
    "title": "SpecSearch",
    "fullTitle": "SpecSearch: Towards Hardware-Aware Efficient Speculative Decoding",
    "href": "https://arxiv.org/abs/2611.22296",
    "venue": "arXiv 2026",
    "authors": [
      "Selin Yildirim",
      "Ali Zeyrek",
      "Deming Chen"
    ],
    "summary": "硬件与负载联合决定投机配置。",
    "problem": "最优方法、K 和精度受设备、显存和 workload 共同约束。",
    "method": "分析成本模型缩小配置空间，再用标定或跨 GPU 学习预测器选择配置。",
    "outcome": "摘要报告四GPU完整标定平均2.01× AR、1.36× vLLM SD；学习器1.30× SD，保留标定吞吐97.36%。结论段AR比值写2.09×。RTX5090短输出DFlash在c2为3.50×、c64为0.76× AR。仅单一target/DFlash；学习器只选静态配置。",
    "locator": "arXiv v1 · Abstract、Fig.2、§§IV、VI–VIII",
    "readDepth": "原文关键章节核验",
    "review": {
      "result": "摘要：2.01× AR、1.36× SD；预测器1.30× SD且保留标定吞吐97.36%。RTX5090短输出c2/c64为3.50×/0.76× AR。",
      "conditions": "Qwen3-4B与DFlash；RTX5090、H100、L40、MI300X；完整标定与held-out GPU预测两种方案。",
      "limits": "仅单一target/drafter；预测器仅静态策略，H100中并发有误差；结论段AR比值2.09×与摘要2.01×不同，采用摘要口径。"
    },
    "evidenceRefs": [
      {
        "section": "Fig.2 / §I",
        "sourceUrl": "https://arxiv.org/html/2611.22296v1",
        "excerpt": "Qwen3-4B DFlash, RTX5090短输出：并发2时3.50× AR，64时0.76×。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§IV-A–C",
        "sourceUrl": "https://arxiv.org/html/2611.22296v1",
        "excerpt": "成本模型排除不可行配置；完整标定测AR、K、精度及动态策略；held-out GPU预测器只选静态配置。",
        "kind": "原文数据摘要"
      },
      {
        "section": "Abstract / §VII–VIII",
        "sourceUrl": "https://arxiv.org/html/2611.22296v1",
        "excerpt": "摘要完整标定2.01× AR、1.36× SD，学习器1.30× SD，保留标定吞吐97.36%；结论段AR比值写2.09×，本文采用摘要口径并保留差异。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "不同 GPU、工作负载与显存约束下选择 vLLM 投机策略。",
      "impact": "固定方法、精度和 K 在某些并发下可能比 AR 慢。",
      "designs": [
        {
          "title": "分析模型",
          "mechanism": "排除超显存配置并定位临界 batch"
        },
        {
          "title": "完整标定",
          "mechanism": "测量可行配置，生成静态及动态 K 策略"
        },
        {
          "title": "学习预测",
          "mechanism": "使用校准数据与 Qwen3-4B LoRA 预测未见 GPU 的静态配置。"
        }
      ],
      "engineering": "论文 §VII：仅单一 target/DFlash，学习预测器目前仅静态配置；不代表动态在线启停或 Ascend 结果。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "方法、结果与限制章节"
    }
  },
  "paper:EAGLE-Pangu": {
    "kind": "paper",
    "title": "EAGLE-Pangu",
    "fullTitle": "EAGLE-Pangu: Accelerator-Safe Tree Speculative Decoding on Ascend NPUs",
    "href": "https://arxiv.org/abs/2603.08088",
    "venue": "arXiv 2026",
    "authors": [
      "Chang Han",
      "Yijie Hu",
      "Jingling Liu"
    ],
    "summary": "Ascend 候选树、缓存分支提交与安全索引。",
    "problem": "迁移 EAGLE 树验证时，mask、缓存布局和索引语义不一定兼容 NPU 后端。",
    "method": "显式 branch/commit cache manager、安全树 tensorization 与 fused teacher verification，保留 eager 参考路径。",
    "outcome": "240 turns 的 MT-Bench/HumanEval-style prompts，fused 路径相对 teacher-only greedy 平均 1.27×，作者报告 p99 2.46×；整套实现结果不能拆成单算子收益，也未证明随机采样语义。",
    "locator": "arXiv abstract · §§3–5",
    "readDepth": "原文摘要核验",
    "review": {
      "result": "fused相对teacher-only greedy平均1.27×、作者报告p99 2.46×。",
      "conditions": "240 turns，MT-Bench/HumanEval-style prompts。",
      "limits": "整套实现不能拆为单算子收益，未证明随机采样语义。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv abstract · §§3–5",
        "sourceUrl": "https://arxiv.org/abs/2603.08088",
        "excerpt": "240 turns 的 MT-Bench/HumanEval-style prompts，fused 路径相对 teacher-only greedy 平均 1.27×，作者报告 p99 2.46×；整套实现结果不能拆成单算子收益，也未证明随机采样语义。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "Cache API分支/提交、移除负索引的树tensorization和fused教师验证；240 turns平均1.27×、p99 2.46× teacher-only greedy，另提供eager参考。",
        "sourceUrl": "https://arxiv.org/abs/2603.08088",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "Ascend NPU 上移植 EAGLE 树验证。",
      "impact": "GPU 树 mask、缓存分支与索引语义不能直接照搬。",
      "designs": [
        {
          "title": "分支提交管理",
          "mechanism": "维护树路径有效缓存"
        },
        {
          "title": "安全 tensorization",
          "mechanism": "构造后端兼容树索引"
        },
        {
          "title": "Fused verification",
          "mechanism": "融合目标验证并保留 eager 参考。"
        }
      ],
      "engineering": "论文提供 Ascend 原型证据，不直接证明当前 vLLM-Ascend main 或随机采样支持。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要"
    }
  },
  "paper:DDTree": {
    "kind": "paper",
    "title": "DDTree",
    "fullTitle": "Accelerating Speculative Decoding with Block Diffusion Draft Trees",
    "href": "https://arxiv.org/abs/2604.12989v1",
    "venue": "arXiv 2026",
    "authors": [
      "Liran Ringel",
      "Yaniv Romano"
    ],
    "summary": "用块草稿边缘分布构造候选树。",
    "problem": "DFlash 并行预测整块但仅验证一条链，错失替代分支。",
    "method": "对逐位置分布定义代理路径分数，以 best-first heap 在固定节点预算下选出前缀闭合树，用 ancestor-only mask 一次验证。",
    "outcome": "Table 1：Qwen3-8B MATH-500 T=0，DFlash 5.56× AR、τ7.79，DDTree 7.52×、τ10.73；每任务、模型、温度选择最优节点预算。最优性针对代理目标，不等于真实概率或墙钟最优。",
    "locator": "arXiv v1 · §§4.2–4.4、Algorithm 1、Proposition 3、§5.1–5.2、Table 1",
    "readDepth": "原文关键章节核验",
    "review": {
      "result": "Qwen3-8B MATH-500 T=0：DFlash 5.56× AR、τ7.79→DDTree 7.52×、τ10.73（含bonus）。",
      "conditions": "8 H200 benchmark，Qwen3-4B/8B/Coder-30B-A3B，T=0/1；Table 1逐模型/任务/温度选最优节点预算16–1024。",
      "limits": "代理目标最优不等于真实分支概率或墙钟最优；最佳预算选择不可直接作为在线静态策略；需要tree attention及KV compact。"
    },
    "evidenceRefs": [
      {
        "section": "§4.2–4.3 Algorithm 1 / Proposition 3",
        "sourceUrl": "https://arxiv.org/html/2604.12989v1",
        "excerpt": "以边缘概率log和为代理，max-heap每次扩展下一兄弟及首个子节点，O(B log B)构造固定预算代理最优树。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§4.4",
        "sourceUrl": "https://arxiv.org/html/2604.12989v1",
        "excerpt": "按树深设置position id，祖先mask评分；目标采样命中子节点则继续，未命中则停止并压缩KV。",
        "kind": "原文数据摘要"
      },
      {
        "section": "§5.1–5.2 Table 1",
        "sourceUrl": "https://arxiv.org/html/2604.12989v1",
        "excerpt": "8 H200 benchmark，Qwen3-8B MATH-500 T=0：DFlash 5.56× AR、τ7.79；DDTree 7.52×、τ10.73；按任务/模型/温度选最优预算16–1024。",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "DFlash 单次块草稿已经输出各位置分布。",
      "impact": "只取一条轨迹浪费其他候选；盲目增加分支增加验证成本。",
      "designs": [
        {
          "title": "代理分数",
          "mechanism": "以边缘概率乘积为路径代理"
        },
        {
          "title": "Best-first heap",
          "mechanism": "在固定节点预算内选前缀闭合树"
        },
        {
          "title": "树验证",
          "mechanism": "祖先 mask 评分，按目标采样结果走树，压缩 KV。"
        }
      ],
      "engineering": "论文 §4.4 使用目标自身解码规则走树；工程需要 tree attention 与 KV compact，最佳预算随设备和负载变化。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "算法与实验章节"
    }
  },
  "paper:Wavefront": {
    "kind": "paper",
    "title": "Wavefront",
    "fullTitle": "Wavefront: Low-Rank Drafting with Parallel Causal Refinement for Speculative Decoding",
    "href": "https://arxiv.org/abs/2611.31638",
    "venue": "arXiv 2026",
    "authors": [
      "Huy Huu Nguyen",
      "Xin Huang"
    ],
    "summary": "低秩基础预测与并行因果精化。",
    "problem": "DSpark 顺序修正头经常覆盖原始预测，完整 LM Head 的高成本基础预测仍需执行；修正沿位置传播。",
    "method": "以学习的低秩 base 替代完整 LM Head，修正头读取块内全部前缀，使用固定次数 Jacobi 并行精化，配合 CUDA Graph 与融合 kernel。",
    "outcome": "Qwen3-8B 上相对 xPress、DSpark、DFlash 平均吞吐分别+2.6%、+10.7%、+23.6%；Qwen3.8-27B 相对 DFlash2、DSpark、xPress +7.6%、+10.6%、+5.0%。收益包含训练结构与执行优化，不能归因于 kernel 单项；作者评测延伸至 c32。",
    "locator": "arXiv · Abstract、§3.2",
    "readDepth": "原文摘要核查",
    "review": {
      "result": "Qwen3-8B相对xPress/DSpark/DFlash +2.6%/+10.7%/+23.6%；Qwen3.8-27B相对DFlash2/DSpark/xPress +7.6%/+10.6%/+5.0%。",
      "conditions": "两模型；作者评测延伸至c32。",
      "limits": "包含训练结构和执行优化，不可单独归因kernel。"
    },
    "evidenceRefs": [
      {
        "section": "arXiv · Abstract、§3.2",
        "sourceUrl": "https://arxiv.org/abs/2611.31638",
        "excerpt": "Qwen3-8B 上相对 xPress、DSpark、DFlash 平均吞吐分别+2.6%、+10.7%、+23.6%；Qwen3.8-27B 相对 DFlash2、DSpark、xPress +7.6%、+10.6%、+5.0%。收益包含训练结构与执行优化，不能归因于 kernel 单项；作者评测延伸至 c32。",
        "kind": "已有解读摘要"
      },
      {
        "section": "Abstract",
        "excerpt": "低秩base及全前缀Jacobi修正；Qwen3-8B相对xPress/DSpark/DFlash平均+2.6/+10.7/+23.6%，长历史+9.6/+14.3/+28.9%；Qwen3.8-27B相对DFlash2/DSpark/xPress +7.6/+10.6/+5.0%，长历史+7.4/+5.8/+6.0%，扩展到c32。",
        "sourceUrl": "https://arxiv.org/abs/2611.31638",
        "kind": "原文数据摘要"
      }
    ],
    "paperDetail": {
      "scenario": "半自回归草稿的完整 LM Head 与顺序因果修正。",
      "impact": "重复高成本基础预测及位置传播限制草稿关键路径。",
      "designs": [
        {
          "title": "低秩 base",
          "mechanism": "学习较便宜的基础投影"
        },
        {
          "title": "并行因果精化",
          "mechanism": "读块内前缀，用固定轮次 Jacobi 精化"
        },
        {
          "title": "融合执行",
          "mechanism": "CUDA Graph 和融合 kernel 配合。"
        }
      ],
      "engineering": "需训练适配草稿结构，收益由训练及 GPU 执行共同产生。"
    },
    "sourceReview": {
      "date": "2026-12-01",
      "level": "原文摘要"
    }
  }
} satisfies Record<string, SpecDecEvidence>;

export function evidence(id: keyof typeof specDecEvidence): SpecDecEvidence {
  return { ...specDecEvidence[id], id };
}
