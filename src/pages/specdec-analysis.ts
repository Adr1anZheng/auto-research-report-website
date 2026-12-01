import { evidence, type SpecDecEvidence } from "./specdec-evidence";
export type { SpecDecEvidence } from "./specdec-evidence";
export type SpecDecProblem = { id: string; title: string; background: string; limitations: string; opportunity: string; evidence: SpecDecEvidence[] };

// Problem-driven review. Paper entries retain their recorded reading depth; PR metadata checked 2026-12-01.
export const specDecProblems: SpecDecProblem[] = [
  {
    id:"physical-budget", title:"架构感知的验证成本与草稿—验证联合预算",
    background:"在线 Serving 中，同一批次往往包含代码、自然语言和工具调用等不同生成任务，其逐位置接受概率与历史长度均不相同。在固定 K 的推测解码中，低置信请求的后部候选可能被大量拒绝；高置信请求却可能因统一长度而无法进一步摊薄目标模型调用。并发升高后，验证行还会与正常输出位置争用计算资源。\n\n这种代价并不是候选数量的线性函数。Dense 模型的额外行可以共享权重读取，MoE 模型则可能激活此前未访问的专家；长上下文 Attention 的 KV 访问、Hybrid 模型的递推状态以及后端 Graph bucket 同样影响边际成本。逻辑 K 下降也未必令物理 query block 缩小，验证长度跨过内核阈值时甚至可能切换到另一种执行计划。",
    limitations:"已有机制已从固定 K 推进到按批配置、逐请求预算分配、架构感知成本与草稿生成前控制。现阶段的主要差异在于决策粒度、成本信息的获取方式，以及逻辑预算能否转换为实际设备工作量。\n\nSpecDec++ 从候选置信度及停止策略出发减少低价值草稿；EVICT 结合候选预期收益与测得的 MoE 验证代价选择候选，HybridSpec 利用目标模型前段路由信息估计实例相关代价。长度曲线便宜但只能反映平均成本，早期路由探测能提供更具体的信息却需要额外执行。Expert Bytes / Best Draft Length 将去重字节比例 u 与有效带宽比 r 分开建模：在忽略固定项差异时，仅当 u < r，去重才减少传输时间。不同 kernel 的有效带宽并不相同，专家复用率不能直接推出验证成本。HybridSpec 的 Qwen3.6-35B-A3B 消融（Table 3）显示，完整方法为 1.83× AR，仅保留 nominal routing 为 1.73×，换回默认 GDN kernel 为 1.74×；固定长度 7 为 1.54×，但该消融同时移除两阶段验证与路由修正。由此可区分成本预测、预算选择和状态算子的贡献。\n\nvLLM 已提供按 batch size 配置 K 的 Dynamic SD，以及按逐请求 survival probability 和启动时实测成本分配全局预算的 Adaptive Verification。#63421 以单次 Triton kernel 降低预算选择本身的开销；#66612 则揭示即使调度已缩短 K，DFlash 草稿仍可能按最大宽度运行。#68129 修复 Step5 验证超过四个 query 时落入 prefill plan 的问题。Ascend #23808 将节点预算扩展至祖先闭合的 MegaTree，但变长节点预算还受图覆盖限制。\n\nForeSpark 把控制前移至并行草稿生成之前，以减少生成后不验证的候选；其与 DSpark 的比较说明联合控制有价值，但生成前的信息不如生成后丰富。对精确随机采样，基于已抽样 token 的筛选还可能改变有效 proposal law，不能直接沿用针对原始提议分布的拒绝采样证明。\n\nDeepInfer 的 MTP variable-length scheduler 已把启动画像与运行时 forward/sampler 残差估计结合；#68677 则说明即使 K 固定，长短历史混合仍可能需要不同 target graph。下一步应比较预测误差与执行路径切换的机会成本，而非重复学习长度表。\n\nD-cut 与 ECHO 已从线性深度及统一批树两种几何出发处理高并发预算；D-cut 的随机提议附录要求因果接纳或预定预算，不能把主文 greedy 验证的事后全局筛选直接用于概率采样；D3Tree 进一步用共享深度/token 的学习式生存率、祖先乘积和 GEMM tile 对齐批预算控制保留节点；低负载不剪枝，且 DSpark 对照只复现长度 head。新策略需要分别对照跨请求排序、节点几何和物理 tile 对齐，不能把所有收益归因于新的置信估计器。",
    opportunity:"可以把候选预算建模为带执行约束的两阶段决策：草稿前根据历史反馈、上下文和后端成本曲线预分配资源；草稿后依据可合法使用的置信信息调整验证范围。成本模型应显式包含实际 query rows、专家覆盖、KV 访问以及 graph/kernel plan，而不是只拟合 K。重点是在收益临界点准确区分成本相近但执行路径不同的配置，并控制特征采集与决策自身的代价。\n\n对随机采样，进一步研究哪些观察量可以用于不改变原提议分布的预算调整；若根据实现的候选重新选择，就推导相应条件提议分布和接受修正规则。可用小词表枚举与统计分布测试先验证语义，再在同一候选轨迹和显存预算下，与最佳固定 K、Dynamic SD、Adaptive Verification、ForeSpark 类联合控制和计入转换成本的离线先知比较。主要指标是实际草稿/验证行、有效输出率、ITL 和 SLO goodput，而非单独追求接受长度。\n\n首先固定候选轨迹，比较启动画像、在线残差和路由感知模型的成本预测误差，再测预算决策的净收益；若简单在线校准已消除差距，则不必增加复杂控制器。",
    evidence:[
      evidence("paper:D-cut"),
      evidence("paper:ECHO"),
      evidence("paper:D3Tree"),
      evidence("paper:SpecDec++"),
      evidence("paper:Expert Bytes / Best Draft Length"),
      evidence("paper:DSpark"),
      evidence("vllm#63421"),
      evidence("paper:ForeSpark"),
      evidence("paper:EVICT"),
      evidence("paper:HybridSpec"),
      evidence("vllm#66612"),
      evidence("vllm#68129"),
      evidence("vllm-ascend#23808"),
      evidence("vllm#68677")
    ]
  },
  {
    id:"state-commit", title:"递推与混合架构中的组合式状态恢复和提交",
    background:"当推测解码验证 K 个候选后只接受其中 A 个时，下一轮模型必须从接受的已计算前缀继续。Transformer Attention 的 KV 通常能够通过有效长度与页表排除未接受后缀，而 GDN、KDA 或 SSM 递推将多个位置的信息合入同一状态，简单缩短 token 数无法恢复正确的矩阵状态。混合模型还包含短卷积历史、Attention KV 和位置元数据，需要让各分量对应同一个逻辑计算边界。\n\n在线 Serving 的连续批处理、抢占恢复、APC 以及流水并行会使暂存状态在不同批次和设备阶段之间传递。输出 token 已经确认也不意味着其对应的所有目标状态已完成计算；异步执行如果提前复用缓冲区或发布缓存块，可能令后续请求读到错误状态。",
    limitations:"接受前缀的状态正确性已有 checkpoint、replay、专用算子和生命周期修复等实现。研究重点不在重新发明回滚，而在跨缓存、流水并行与异步提交时维持同一计算边界并减少必要等待。\n\nBatchSpec 的关键问题是连续矩形张量的布局同步不变量；原文附录 F 明确 paged/varlen 布局不受同一对齐不变量约束；ReplaySSM 通过检查点与输入记录重建有效状态，减少每个候选位置保留完整状态的需求；Twig 将树形递推状态因子化，支持并行验证后只恢复接受路径。它们分别改善状态存储、恢复或候选几何，但具体布局、精度及可复用条件不同。\n\n工程证据进一步说明正确的递推算子并不足够。SGLang #40001 发现非末级 PP stage 没有提交接受状态，且较深流水中回传结果可能与另一 microbatch 的暂存行配对；接受长度正常时准确率仍可能显著下降。vLLM #66595 提议把接受 token 的 replay 放入下一轮 verify，在缓存块边界或请求离开时仍须先完成提交。Ascend #23335 将 RecoverSSM 提交移到侧流，协调 ready/done 事件、资源所有权、异常和连接器边界；#22548 提供专用 TileLang verify/commit，降低算子本身的代价。后两项仍为开放提案，且专用算子的数值契约来自特定集成环境。#23335 最新同版本 A5 配对消融中，capture+async 与 capture+sync 的全量吞吐分别为 10072.487 和 10106.231 tok/s，稳定请求子集方向相反；未证明异步有稳定净收益。历史 +7.60% 属不同冻结源码的 RecoverSSM 联合优化，不可归因于异步提交。\n\n因此，回滚算子、状态表示、请求身份及执行生命周期是不同问题；局部算子更快不保证异步流水中合法的状态提交可以被完全隐藏。\n\n#23193（已合入）的 anchor-first grouped-conv 宽度错误及 SGLang #34043 的 radix 命中状态污染表明，正确性还取决于实际 query layout 与缓存身份。组合式协议应先从这些失效模式提取不变量，而不是默认重写全部状态管理。",
    opportunity:"研究可组合的 accepted-prefix 状态协议，使不同后端的状态分量明确关联请求身份、已计算位置、执行 epoch 和物理存储生命周期。对 Attention KV、递推矩阵、卷积历史和 metadata 分别定义 tentative、committed 和 reusable 的边界，并保留后端专用的 snapshot、replay 或 factorized reconstruction 实现。在不复制整份状态的前提下，探索延迟提交与 cache publication、抢占恢复、PP microbatch 配对的兼容性。\n\n性能上，将必要的恢复工作与可异步重叠的状态准备分离；只有被后续消费者依赖的 commit 才应进入等待集合。验证应包含接受长度 0 至 K、全接受及修正 token、重复多轮、前缀命中、请求重排、抢占、PP overlap；以相同计算边界的状态与 logits 为正确性参照，并比较内存流量、暴露提交时延及端到端输出吞吐。以现有 RecoverSSM 和专用算子为基线检验公共协议是否值得引入。\n\n核心不是重新提出回滚，而是检验现有 replay 与异步提交在跨请求、跨缓存边界组合时是否存在可消除的冗余同步或数据复制。以已有实现的状态不变量和真实失败案例为约束，先验证同一接受路径的各状态分量，再归因性能。",
    evidence:[
      evidence("paper:BatchSpec"),
      evidence("paper:Twig"),
      evidence("sglang#40001"),
      evidence("paper:ReplaySSM"),
      evidence("paper:HybridSpec"),
      evidence("vllm#66595"),
      evidence("vllm-ascend#23335"),
      evidence("vllm-ascend#22548"),
      evidence("sglang#34043"),
      evidence("vllm-ascend#23193")
    ]
  },
  {
    id:"history", title:"长上下文与智能体任务中的草稿—目标信息协同",
    background:"长上下文推理与 Agent 多轮任务使两种原本不明显的成本同时增长：目标模型验证需要读更长的历史，草稿模型如果维护完整 KV 或重新投影目标隐藏特征，也要支付额外的计算和显存成本。当目标使用混合或线性 Attention 时，目标每轮推进可能很便宜，完整历史草稿反而成为瓶颈。\n\n另一方面，Agent 工作流中的工具调用格式、代码片段、重复模板与多轮反馈具有不同于一般对话的冗余结构。预测下一个局部片段未必需要草稿保留目标模型的所有历史，但过度删除信息会损伤特定任务的接受率，增加重新验证的次数。草稿与目标的历史表示是否必须相同，是值得独立研究的问题。",
    limitations:"已有方法分别减少草稿历史访问、草稿 KV 分配和改变候选信息来源。三者对接受进度、访存与容量的影响不同，且不应与裁剪目标模型上下文的有损方法混淆。\n\nMagicDec 和 LongSpec 说明有界或稀疏草稿 KV 能降低长上下文成本；Windowed-MTP 针对原生预测模块的完整历史代价限制草稿注意力窗口；论文附录 A 记录滑窗已由 SGLang #32673 合入，但紧凑 ring buffer 尚未上游，读取集合缩减不能直接视为物理容量回收。DLite 从目标局部特征进行历史无关预测，AgentSpec 利用工作流的语义分段与 Agent-level redundancy 组织候选和预算。它们分别改变草稿历史访问、信息接口、候选来源与批内分配，不能统一归为简单的 KV 压缩。AsymSpec 将完整上下文与压缩上下文的小模型分布差异用于修正目标 logits，且以 CDA gate 控制接受；原文明示不严格保持目标分布，属于不同的质量—效率契约。\n\n社区 #63245 的 EAGLE-3 draft-only window 在 A40 的 32K 实验中同时改善接受长度与速度，说明历史缩减有时能够修正草稿对长历史的适应问题；#64109 则只为 DFlash/DSpark 实际会读取的尾部保留 KV 块，主要降低容量预留。两者的作用机制不同。#61589 通过 lookahead token 扩展本地 prefix cache 的块身份，解决部分草稿依赖块后一个 token 时的错误复用条件。REST 以文本匹配与检索代替神经草稿，为历史复用提供另一种信息接口。在 #61589 的单 GB200 Qwen3.6-27B prefix-repetition 实验中，命中率由 72.7% 升至 85.0%，请求吞吐由 9.09 升至 12.43 req/s。#64109 的固定 24 GiB 容量实验则虽增加 10.7% 的 KV tokens，峰值运行请求数仍为 11、吞吐变化在噪声内。两者分别说明修复缓存复用边界与减少容量预留可能影响不同瓶颈。",
    opportunity:"可以从信息需求而非单纯窗口长度出发设计草稿：根据任务阶段、上下文长度与历史重复性选择局部窗口、检索片段或目标中间特征，并按实际状态所有权组织 KV。对于轻量预测模块，研究训练目标能否同时兼顾接受分布、草稿历史访问量及特征传递成本；对检索路径，研究 committed history 与 APC 的互补性，以及历史更新与 cache reuse 的协议。\n\nSGLang #34043 的 fresh/resume 对照进一步表明，即使文本前缀完全相同，缓存命中恢复的 short-conv 状态仍可能错误。需要把信息裁剪和物理状态复用分别验证。\n\n评测时保留目标完整上下文作为精确推测基线，按历史长度、代码/工具调用/自然语言等工作流分层，比较固定窗口、动态窗口、目标特征和检索策略。固定总 HBM 与目标模型，单独观测接受长度、草稿投影、KV 容量、TTFT 与多轮输出 goodput。若使用不完整目标上下文，应额外报告相对于完整目标的质量变化，不能借用精确推测的分布保证。\n\n优先做同 checkpoint 的窗口开关及物理分配对照，再比较训练不同的 DLite/LongSpec；若历史截断提高接受率，进一步判断是位置或训练长度失配，还是历史内容的影响。",
    evidence:[
      evidence("paper:Windowed-MTP"),
      evidence("paper:DLite"),
      evidence("paper:AgentSpec"),
      evidence("paper:AsymSpec"),
      evidence("paper:REST"),
      evidence("paper:MagicDec"),
      evidence("paper:LongSpec"),
      evidence("vllm#63245"),
      evidence("vllm#64109"),
      evidence("vllm#61589"),
      evidence("sglang#34043")
    ]
  },
  {
    id:"distributed", title:"分布式投机的通信契约与专家负载协调",
    background:"大模型在线部署常使用 TP、DP、EP 或 PP 的组合。在 MoE 的 collective-coupled 配置中，额外验证 token 不仅增加 GEMM 行数，也改变专家覆盖、跨设备 dispatch/combine 和每个 rank 的工作量。若某个专家 rank 接收到大量候选，其余 rank 可能在通信边界等待；图填充产生的无效行甚至可能集中路由到一个专家。\n\n不同请求的接受概率及并发度因 rank 而异，局部最优 K 未必相同。但各 rank 不能任意决定参与 collective 的布局与顺序；同样总行数也可能对应不同的逐请求边界。问题在于怎样保留有价值的异质性，同时使共享通信计划合法且代价可控。",
    limitations:"多卡投机已有 TP 决策一致性、padding mask 与 DP 图容量协调等工程机制。它们分别解决不同层面的正确性和效率问题；专家路由与最慢 rank 的联合代价仍依赖部署条件。\n\nHybridSpec 利用路由信息改善验证成本选择，其主实验的固定候选及统一验证长度与多 rank 不规则执行仍是不同场景。vLLM Dynamic SD 对存在 DP collective 耦合的 MoE 默认回退至静态 K；#62769 则由 TP rank0 广播 Adaptive Verification 的预算和逐请求容量，解决布局分歧：真实 TP2/4 回归覆盖等总量但请求边界不同的情形，作者的 ROCm serving 对照 c1/c16/c64 吞吐变化分别为 +0.9%、+0.1%、−0.1%；trimmed step 的无重叠最坏附加通信约 64–68 μs。#70653 进一步针对 DFlash2 近似平局造成的跨 TP 候选分歧，在选择前汇总条件分数；该方案增加归约，性能与一致性需要共同衡量。\n\nAscend #20242 修复 FULL graph 无效填充行造成的 MC2 专家热点。其 TP16/EP16 对照中，c1 有 8/16 padding 行，TPOT 92.5→83.9 ms；c16 无 padding，113.1→113.3 ms。该条件性结果将虚假填充负载和真实专家热点区分开。vLLM #70191 尝试在 DP 同步选择图之后，利用已确定图容量接纳更多 DSpark 候选，减少预算过于保守导致的空闲。这些机制分别优化决策一致性、虚假行与图容量使用，尚不能由单一长度曲线解释真实专家路由、慢 rank 和通信重叠之间的关系。\n\nWISP 则研究端云草稿与验证的异构部署，以验证时延估计和 SLO 批调度控制干扰；其网络契约不能与 TP/EP collective 混为一谈，但提供了不同的资源协调基线。",
    opportunity:"在保持 collective 参与、顺序和 layout 契约的前提下，研究 rank 间共享预算与局部可变验证长度的表示：可以先确定公共容量或图桶，再在其中分配实际候选；也可以结合低成本的专家覆盖、负载和上下文信息协调候选，而非对所有 rank 使用相同长度。需要把协调消息、附加归约、填充、最慢 rank 等待及局部策略受限的机会损失计入成本。\n\n实验应在已启用 padding mask 和现有 TP/DP 协调机制的基础上，固定真实候选与路由轨迹比较统一长度、已有自适应预算、ragged 执行及图容量 refill。分别记录真实与无效行、专家直方图、dispatch/combine 时延、rank 间空泡及尾延迟。仅当收益来自投机特有的候选选择或通信契约时，才构成此处的独立研究机会。\n\n最直接的实验是固定共享图容量、逐请求候选和真实路由轨迹，仅改变有效行的分配，观察最慢 rank 的暴露时延。TP 布局一致性与 padding mask 已有可复用实现，不必重新设计。",
    evidence:[
      evidence("paper:EVICT"),
      evidence("paper:HybridSpec"),
      evidence("vllm#62769"),
      evidence("vllm-ascend#20242"),
      evidence("vllm#70191"),
      evidence("vllm#70653"),
      evidence("paper:WISP")
    ]
  },
  {
    id:"critical-path", title:"草稿—验证—采样的关键路径与算子协同",
    background:"低并发交互式推理往往以降低每个输出 token 的等待时间为目标。并行草稿虽然减少模型前向次数，但顺序精化、LM Head、跨 rank 归约、拒绝采样、metadata 及 device/host 同步仍可能串行暴露。更高并发下，验证内核、状态访存和通信又可能替代草稿成为瓶颈。单阶段耗时只有处于执行依赖图的关键路径上，才直接影响整轮时延。\n\n不同草稿架构的计算形态也不同：小型 AR 草稿重复访问权重，EAGLE 利用目标特征仍有多轮预测，DFlash 将多个预测位置并行化，DSpark 在并行主干后保留 Markov 精化。对于后者，进一步加速主干未必能够消除顺序采样和概率缓存成本。",
    limitations:"现有工作已通过并行草稿、专用执行器、图捕获、同步消除、权重驻留和融合减少串行开销。需要先确定哪一阶段仍暴露在整轮关键路径，再解释各局部收益。\n\nEAGLE-3、DFlash 与 DSpark 改变了草稿计算依赖；Weights That Stay 将串行 head 的不可变投影权重驻留到整个 walk：H100 B1、V152k 的同 INT8 消融中，单次融合使拟合每步成本改善 1.49×，驻留再改善 2.53×；V248k 的部分驻留仍需约 41 MB/step。融合、驻留与词表裁剪是不同的数据移动优化。工业实现已开始复用目标专用执行器并融合草稿阶段。vLLM #68701 在 Kimi K3.1 的专用 DSpark 路径中将草稿耗时由 751 降至 463 μs，但完整 step 仅由约 8.39 降至 8.12 ms，原草稿占比不足一成。这说明局部降幅很大时，整轮收益仍受 Target Verify 主导。\n\nAscend #20254 针对 910B 的拒绝采样 host dispatch 开销提议将多 kernel 纳入单次 ACL Graph；#22473 在所有草稿 attention groups 使用 FA3 的条件下跳过 CPU 长度回读，作者的 Step5 decode-only profile 中草稿至下一目标前向的间隔由约 2.265 ms 降至 0.057 ms。#23657 进一步针对 DSpark 的 reduced vocabulary，让 Markov 每步在紧凑词表中采样，最后映射至目标词表，代价是额外的紧凑缓存与支持条件。已有融合、异步及图优化逐步移动关键路径，因此不能仅以某个历史慢 kernel 为研究动机。\n\nNanoSpec 的动态紧凑词表将草稿输出投影变为信息选择与数据搬运问题；Saguaro 尝试在当前验证期间预测提交路径并提前草拟下一轮。后者改变跨轮依赖图，原文使用独立 draft GPU；几何 fan-out 与 proposal 概率重加权必须分别对照，不能当作同设备 stream 优化。\n\nWavefront 以低秩 base 与固定轮次并行因果精化减少全词表投影和顺序依赖；MineDraft 将不同请求批的草稿和验证重叠，原实验 TP4 target 外另加独立 draft GPU，且禁用 chunked prefill；和 Saguaro 针对同请求未来提交路径的提前投机不同。应把跨批流水作为独立基线：若双批导致 target 利用率下降、额外 KV 常驻或排队时延上升，隐藏草稿不一定改善服务。",
    opportunity:"以整轮执行 DAG 为优化对象，而非逐个 kernel 独立追求最低时延。对不同 batch、K 和模型架构识别 draft、verify、sampler、metadata 与通信的暴露区间，先量化实际可消除的串行比例。对重复权重访问或 Markov 精化，可探索驻留与局部融合；对 sampler/metadata 可探索设备端数据流、跨阶段融合和减少中间材料化；对已经重叠的工作，应重点评估资源竞争而不是简单累加节省时间。\n\n采用固定候选与真实生成的双重实验：前者确保性能因果可归因，后者检查接受分布、随机采样与吞吐是否保持。对照最新专用执行器、已有 ACL/CUDA graph 和同步消除路径，并报告端到端 ITL、TPOT 及输出吞吐；依据关键路径占比估计优化上限，将主要来自状态恢复或执行形状的问题分别归入对应研究方向。\n\n将 MineDraft 跨请求批重叠、Saguaro 同请求跨轮预测、Wavefront 固定轮次因果精化分别作为不同依赖变换。若现有图捕获和融合已使草稿几乎不在关键路径，则优先转向验证或状态流量，而不是继续优化局部草稿 kernel。",
    evidence:[
      evidence("paper:MineDraft"),
      evidence("paper:EAGLE-3"),
      evidence("paper:DFlash"),
      evidence("vllm-ascend#22473"),
      evidence("paper:DSpark"),
      evidence("paper:Weights That Stay"),
      evidence("vllm#68701"),
      evidence("vllm-ascend#20254"),
      evidence("vllm-ascend#23657"),
      evidence("paper:NanoSpec"),
      evidence("paper:Saguaro"),
      evidence("paper:Wavefront")
    ]
  },
  {
    id:"profitability",title:"动态服务负载下的投机启停、资源回收与性能评测",
    background:"实际请求到达率、生成长度与内容分布并不稳定。交互服务可能在低并发时追求 ITL，在突发负载时转向吞吐和 SLO goodput；RL rollout 则从大批量逐渐进入少量长尾请求。投机配置在一个稳定 operating point 上有效，不意味着在整段服务轨迹上有效。\n\n即使将 K 设置为 0，推测框架仍可能保留草稿权重、KV、概率缓存和 graph workspace，或者继续执行状态维护与特殊采样路径。因而关闭候选、恢复普通解码执行、释放推测资源是三个不同层次的问题；固定 batch 测试难以揭示资源迁移、冷启动、重新捕获和重新填充缓存带来的转换成本。",
    limitations:"已有策略能够按负载选择 K、提议方法或验证预算，社区也已处理部分不必要的 prefill 资源与运行时开销。是否真正回到 AR 路径、释放显存及改善动态负载 goodput，是不同层次的评价。\n\nBanditSpec 利用 bandit 选择推测配置，SmartSpec 从 goodput 优化服务，AdaServe 将验证预算与多 SLO 关联，TableTune 则测量 batch size × draft length 成本表，运行时只纠正接受率而不更新成本。其 DFlash K8 实际 step 成本可达零接受画像的 1.3–1.9 倍，c128 仍落后最优固定 K 约 10%；这正是静态成本画像的边界。SmartSpec 的草稿 prefill 禁用则作用于新请求整个生命周期，不是瞬时启停。这些策略可以改善稳定或变化负载下的配置选择，但实际部署还取决于候选配置是否同时驻留、图捕获与可用 KV 容量是否发生变化。SPEED-Bench 与 Performance or Illusion? 进一步强调任务分布与基线设置对评价的影响。\n\nvLLM #65175 修复 XPress 的接受率估计器后，AV 在 c1/c8 仍约损失 8% 吞吐，而 c32 起超过关闭 AV 的配置，证明修复算法后仍有实际收益边界。#62784 已在没有请求需要候选时令 K=0，但仍维护草稿上下文状态；#67291 在 P/D 的 context-KV-only prefill 路径取消无用的草稿 metadata builder 与 workspace。Ascend #22485 按实际状态消费者释放 DSpark 不使用的 HC buffer。SGLang #50966 的作者实验中 steps=0 的 KDA ReplaySSM 路径仍比真正普通解码慢 7–16%，因而提议原地提交单 token。这些工作表明策略启停与真实资源生命周期必须共同考察。\n\nEfficientRollout 进一步面向持续更新的 RL policy，通过量化自草稿和长尾负载启停避免独立草稿漂移；其 v2 摘要报告相对 accelerated AR rollout 基线，rollout 时延最高下降 24.2%、RL 端到端时延最高下降 15.6%；训练场景的完整 rollout 完成时间不能与在线服务 goodput 混用。\n\nSpecSearch 已将方法、长度与精度联合选择纳入设备和 workload 搜索；其完整标定支持动态 K，而学习预测器目前仅选静态配置。因此新的启停机制需要超越静态配置画像，显式衡量切换和资源恢复成本。Performance or Illusion? 的组合 proposer oracle 假设完美选择，且未计草稿 KV 恢复，适合作为理想上界而非部署结果。",
    opportunity:"研究面向长时间负载轨迹的多层配置切换机制：先建立普通解码、固定 K、现有动态策略的实际 operating regions，再决定何时减少 K、切换至真正 AR 路径或释放非必要草稿资源。引入负载预测、切换滞回及资源恢复预算，避免频繁变化带来的重新捕获、加载和缓存失效；对于 P/D 部署，区分必须交接的草稿 KV 与仅 Decode 需要的权重、图及 workspace。\n\n评价不应只使用一个固定并发点。可使用阶跃、突发和长尾 RL rollout、多轮 Agent 到达轨迹，固定总 HBM、目标精度和 SLO，比较调优 AR、最优固定投机配置、已有在线策略及计入转换成本的离线分段选择。报告 p50/p95/p99 ITL、TTFT、输出吞吐、SLO goodput、可用 KV tokens、切换恢复时间和状态正确性。研究机会在于策略收益能否覆盖切换、资源准备和容量机会成本，而不是再实现一个单纯的 K 控制器。\n\n现有策略已能选择 K 或 proposer，剩余问题在于策略变化是否真正改变物理资源驻留与可服务容量。至少对照常驻 K=0、独立无投机 AR 与包含恢复成本的切换方案；在同样流量轨迹下若频繁切换抵消收益，应保留静态或低频策略。",
    evidence:[
      evidence("paper:SpecSearch"),
      evidence("paper:BanditSpec"),
      evidence("paper:SmartSpec"),
      evidence("paper:AdaServe"),
      evidence("paper:TableTune"),
      evidence("paper:SPEED-Bench"),
      evidence("paper:Speculative Decoding: Performance or Illusion?"),
      evidence("vllm#65175"),
      evidence("vllm#62784"),
      evidence("vllm#67291"),
      evidence("vllm-ascend#22485"),
      evidence("sglang#50966"),
      evidence("paper:EfficientRollout")
    ]
  },
  {
    id:"sampling-correctness", title:"推测采样的输出正确性与生成约束",
    background:"标准推测解码允许草稿与目标模型的分布不同，但候选只有在符合验证规则时才能成为输出。贪心解码要求保持目标模型的确定性选择；随机解码则要求最终输出遵循目标模型的参考采样分布，而不是要求不同随机运行逐字相同。若基于已采样 token 重新筛选候选、修改词表支持或跨位置应用 grammar/禁用词约束，验证器必须使用实际提议与目标分布，不能把候选行视为相互独立的普通请求。否则，即使接受率较高、吞吐改善，也可能改变输出分布或违反生成约束。",
    limitations:"标准线性推测采样的分布正确性已有明确算法与证明。Leviathan et al. 的 Algorithm 1 使用实际条件提议分布进行接受与残差纠正；Block Verification 在给定提议及固定长度条件下改变验证规则，仍保持目标分布并改善期望输出；temperature=0 时退化为逐 token 验证。两者为正确性分析提供成熟参照。\n\n扩展机制的关键是保持这些证明的前提。DSpark 的 Appendix A 说明事后候选筛选可能改变有效 proposal law；ForeSpark 在草稿生成之前控制预算，改变了决策时机；§7.5 亦报告 temperature=1 的吞吐实验，但性能对照并非随机分布证明。工程方面，vLLM #70590 补充 MRV2 状态化 logits processor 的文档、示例和 GPU 测试，说明候选行的条件上下文以及禁用词约束如何在投机模式中保持有效；该 PR 并非通用运行时修复，其测试也不能代替分布证明。树拓扑、祖先 mask 和状态提交则在候选树及状态恢复问题中另行讨论。",
    opportunity:"标准线性精确推测采样已有成熟解决方法，无需将其本身作为新的研究缺口。对于自适应筛选、块式或树式提议、约束生成等扩展，先确认实际条件 proposal law、目标采样规则及约束状态的对应关系，再采用小词表概率枚举、固定候选负对照、随机分布检验和多轮状态 oracle 分别验证。若现有规则已覆盖目标场景，应优先复用；只有明确证明或实验暴露缺口时才提出新验证算法。",
    evidence:[
      evidence("paper:Leviathan et al."),
      evidence("paper:Block Verification"),
      evidence("paper:DSpark"),
      evidence("paper:ForeSpark"),
      evidence("vllm#70590")
    ]
  },
  {
    id:"tree-verification",
    title:"候选几何、分支条件与验证规则的协同设计",
    background:"候选树能够在一次目标前向中覆盖多个可能延续，但节点数、深度、分支条件概率和实际物理执行行是不同变量。块并行草稿输出的边缘分布未必适用于离开主链后的前缀；树越宽，未访问分支的 KV、递推状态和验证算力越可能成为无效工作。更重要的是，树结构和采样规则共同决定真正的 proposal law，评分较高并不意味着可以任意接受。",
    limitations:"已有候选树通过共享前缀和祖先约束增加覆盖范围，且已有硬件成本感知拓扑和动态裁剪方法。此处重点是候选几何、物理执行形状与状态提交；验证规则的分布正确性单独讨论。\n\nSpecInfer 用祖先 mask 共享前缀，Sequoia 联合树拓扑、设备成本与验证算法。Block Verification 表明即使候选不变，改变合法接受规则也可提高期望输出；标准推测采样的分布证明则要求实际条件提议分布。DDTree 从块扩散的逐位置边缘分布构造固定预算树，DForkTree 再通过历史 PMI 改善分叉分数，JetSpec 在草稿隐藏表示上施加块内因果约束，改善深度分布，但仍用共享深度分布构树，并非对实际每条采样分支重新前向。DForkTree 的 Table 2 在固定 64 节点/23 位置下将 marginal scores 的 515 tok/s 提高到单权重 trigram PMI 的 550 tok/s，而 fork-aware 权重进一步达到 554 tok/s。主要可见增益来自历史信息，额外分叉权重的边际收益尚未单独得到稳健验证。JetSpec 则需要专门训练，单流高预算和线上 vLLM 实验是两类证据。Ascend #23324 提议将树构建、祖先注意力、GDN/卷积、KV compact 和 ACLGraph 集成到 MRV2，GSM8K 的线性 K15→树预算 32 从 148.37 到 189.77 tok/s，但 MRCR 树预算 32 为 51.15 tok/s，基本等于线性 K7 的 51.16；#23808 进一步动态裁剪树。#70590 还说明采样约束本身可以有跨位置状态，不能把每个候选行当作独立请求。\n\nCAST、ECHO 与 D3Tree 分别将硬件成本、批内深宽竞争和学习式节点生存率纳入树优化；必须比较相同候选质量和有效物理行约束。EAGLE-Pangu 的 NPU 分支提交、安全索引及 eager 对照进一步说明树移植需要验证后端状态不变量，不只是实现一个 tree attention kernel。",
    opportunity:"区分候选几何选择、真实条件提议与合法 verifier 三个层次，研究在相同节点预算和后端约束下，哪些分叉能提高有效前缀覆盖，以及何时链式块已足够。比较相同 drafter/target 下的链、静态树、代价感知树、PMI 修正和因果草稿；再固定候选图比较标准、block 或适用的树验证规则。先用小词表概率枚举、祖先 mask 与接受路径状态 oracle 检查正确性，再扫描节点/深度、图桶、长历史与负载。报告真实验证行、树构建成本、接受长度、ITL 与 goodput。若改用有损规则，单独报告质量契约；不把目标分布保持当作自动成立。\n\nDDTree 已给出固定节点预算下的代理最优树，CAST 和 D3Tree 已覆盖成本感知与生存率剪枝。研究空间应聚焦于真实条件路径概率、执行形状与 verifier 联合优化的增量价值：固定物理验证预算比较树拓扑，固定拓扑比较验证规则，避免把不同训练和后端带来的收益混为一谈。",
    evidence:[
      evidence("paper:CAST"),
      evidence("paper:ECHO"),
      evidence("paper:D3Tree"),
      evidence("paper:EAGLE-Pangu"),
      evidence("paper:Leviathan et al."),
      evidence("paper:SpecInfer"),
      evidence("paper:Sequoia"),
      evidence("paper:Block Verification"),
      evidence("paper:DForkTree"),
      evidence("paper:JetSpec"),
      evidence("paper:DSpark"),
      evidence("vllm-ascend#23324"),
      evidence("vllm-ascend#23808"),
      evidence("vllm#70590"),
      evidence("paper:DDTree")
    ]
  },
  {
    id:"draft-alignment",
    title:"草稿训练、表示与 Serving 有效进度的协同优化",
    background:"草稿更准确不一定更快。训练目标可能优化逐 token 准确率或 KL，却未优化首次拒绝之前的有效前缀；模型加深、特征注入、词表投影和自回归精化又增加实际执行成本。目标 checkpoint、温度与任务分布变化时，同一个训练好的草稿也可能失去收益。这里研究如何改变提议本身，与固定候选轨迹上的执行优化不同。",
    limitations:"草稿训练、目标特征、并行结构及词表局部性已有多种优化路径。接受长度是中间指标；比较草稿设计必须同时控制目标、训练条件、实际执行成本与验证契约。\n\nDistillSpec 将蒸馏数据与解码策略对齐，EAGLE-3 通过多层目标特征和 training-time test 缓解训练推理差异；DFlash 改用并行块主干，DSpark 引入顺序精化。REAL Loss 直接针对真实随机采样期望接受长度，而非仅用 greedy token accuracy；其同一 Domino 草稿的五种子对照中随机接受长度 4.792 对 4.740（static LK），而 greedy 下 static LK 略优；主要价值在纠正路径估计偏差及降低梯度方差，而非已证明服务加速。Wavefront 使用低秩 base 和读取块内全部前缀的并行修正头，改变草稿结构及执行依赖。NanoSpec 与 Ascend #23657 则从词表局部性和 reduced-vocab 采样改变实际 LM Head/Markov 成本，说明草稿结构与执行接口都决定收益。",
    opportunity:"把草稿设计评价从单一接受率提升为固定 target、质量合同、训练预算和部署资源下的 Pareto 前沿：分别测条件生存概率、每轮有效进度、实际草稿耗时、验证成本与显存。对齐训练比较同结构不同损失和数据分布；结构比较固定训练条件下的深度、块宽、特征与词表表示；执行比较固定候选轨迹的 runtime 优化。只有控制上述混杂后才能判断收益来自提议质量、训练规模、候选结构还是 kernel。优先复用已有公开草稿与训练框架，先验证既有结构在实际任务分布上的 headroom，再决定是否训练新模型。\n\nREAL Loss 的同结构 loss 对照适合作为训练目标实验，Wavefront 的低秩 base 与并行精化适合作为结构对照；两类改动都应与实际 Serving 成本一起评价。",
    evidence:[
      evidence("paper:DistillSpec"),
      evidence("paper:EAGLE-3"),
      evidence("paper:DFlash"),
      evidence("paper:DSpark"),
      evidence("paper:REAL Loss"),
      evidence("paper:NanoSpec"),
      evidence("paper:JetSpec"),
      evidence("vllm-ascend#23657"),
      evidence("vllm#66612"),
      evidence("paper:Wavefront")
    ]
  }
];

export type SpecDecBaselineSource = { title: string; href: string; note: string };

// Public upstream implementation sources are distinct from paper/PR cards.
export const specDecBaselineSources: Record<string, SpecDecBaselineSource[]> = {
  "physical-budget": [
    {
      "title": "vLLM Dynamic SD",
      "href": "https://github.com/vllm-project/vllm/blob/24bf1ef10180c6c773ac67ef722877e0f0b4ab22/docs/features/speculative_decoding/dynamic_speculative_decoding.md",
      "note": "按 batch size 查表选择 K（含0）；耦合 MoE DP 回退静态 K，dense 独立 DP 不同。"
    },
    {
      "title": "vLLM Adaptive Verification",
      "href": "https://github.com/vllm-project/vllm/blob/24bf1ef10180c6c773ac67ef722877e0f0b4ab22/docs/features/speculative_decoding/adaptive_verification.md",
      "note": "全局 survival probability 排序 + startup 形状成本画像；当前快照要求 FULL graph、支持 device-decided query length，排除 LoRA/PP。"
    },
    {
      "title": "DeepInfer variable-length MTP scheduler",
      "href": "https://github.com/deepseek-ai/DeepInfer/blob/a679bb86ce36e883a98a97733492b686e5b9a08e/csrc/engine/mtp_varlen.hpp",
      "note": "维护 sampler 滑动中位数和分 graph size 的 forward 残差估计，结合启动画像进行动态预算。"
    }
  ],
  "state-commit": [
    {
      "title": "vLLM-Ascend SpecDec guide",
      "href": "https://github.com/vllm-project/vllm-ascend/blob/518e373bc375500675e0568eb091495e28eb0ac3/docs/source/user_guide/feature_guide/speculative_decoding.md",
      "note": "模型、方法、硬件和验证规则支持以具体版本为准。"
    },
    {
      "title": "SGLang SpecDec guide",
      "href": "https://github.com/sgl-project/sglang/blob/f4c16239a557734690ff6652e392f36ac3788798/docs/docs/advanced_features/speculative_decoding.mdx",
      "note": "区分 MTP、DFlash、block verification 与 overlap 的支持条件。"
    }
  ],
  "history": [
    {
      "title": "SGLang #32673 · Built-in EAGLE/MTP draft window",
      "href": "https://github.com/sgl-project/sglang/pull/32673",
      "note": "已合入；共享 draft-decode index builder 缩短 KV 列表，适用 Triton 与 FlashInfer draft backend。论文中的 ring-buffer reclaim 不属于此 PR。"
    },
    {
      "title": "DeepInfer deployment Q&A",
      "href": "https://github.com/deepseek-ai/DeepInfer/blob/a679bb86ce36e883a98a97733492b686e5b9a08e/doc/inference_deployment_qa.md",
      "note": "YOCO/SWA 的 APC hit 与可回溯尾部、DSpark变长验证相互约束；生产部署机制实例。"
    }
  ],
  "distributed": [
    {
      "title": "vLLM Dynamic SD",
      "href": "https://github.com/vllm-project/vllm/blob/24bf1ef10180c6c773ac67ef722877e0f0b4ab22/docs/features/speculative_decoding/dynamic_speculative_decoding.md",
      "note": "按 batch size 查表选择 K（含0）；耦合 MoE DP 回退静态 K，dense 独立 DP 不同。"
    },
    {
      "title": "vLLM Adaptive Verification",
      "href": "https://github.com/vllm-project/vllm/blob/24bf1ef10180c6c773ac67ef722877e0f0b4ab22/docs/features/speculative_decoding/adaptive_verification.md",
      "note": "全局 survival probability 排序 + startup 形状成本画像；当前快照要求 FULL graph、支持 device-decided query length，排除 LoRA/PP。"
    }
  ],
  "critical-path": [
    {
      "title": "DeepInfer TileLang verification scheduling",
      "href": "https://github.com/deepseek-ai/DeepInfer/blob/a679bb86ce36e883a98a97733492b686e5b9a08e/deepinfer/model_executor/layers/tilelang_ops/schedule_mtp_varlen.py",
      "note": "实际变长验证的设备执行入口；硬件、编译环境及模型条件需匹配。"
    }
  ],
  "profitability": [
    {
      "title": "vLLM Dynamic SD",
      "href": "https://github.com/vllm-project/vllm/blob/24bf1ef10180c6c773ac67ef722877e0f0b4ab22/docs/features/speculative_decoding/dynamic_speculative_decoding.md",
      "note": "按 batch size 查表选择 K（含0）；耦合 MoE DP 回退静态 K，dense 独立 DP 不同。"
    }
  ],
  "sampling-correctness": [
    {
      title: "vLLM Rejection Sampler",
      href: "https://github.com/vllm-project/vllm/blob/24bf1ef10180c6c773ac67ef722877e0f0b4ab22/vllm/v1/worker/gpu/spec_decode/rejection_sampler.py",
      note: "核查目标与草稿概率、接受前缀和修正 token 的实际实现；具体方法和采样配置以该源码快照为准。"
    },
    {
      title: "vLLM Adaptive Verification",
      href: "https://github.com/vllm-project/vllm/blob/24bf1ef10180c6c773ac67ef722877e0f0b4ab22/docs/features/speculative_decoding/adaptive_verification.md",
      note: "核查动态验证适用条件和候选预算的控制边界。"
    }
  ],
  "tree-verification": [
    {
      "title": "vLLM-Ascend SpecDec guide",
      "href": "https://github.com/vllm-project/vllm-ascend/blob/518e373bc375500675e0568eb091495e28eb0ac3/docs/source/user_guide/feature_guide/speculative_decoding.md",
      "note": "模型、方法、硬件和验证规则支持以具体版本为准。"
    },
    {
      "title": "vLLM Adaptive Verification",
      "href": "https://github.com/vllm-project/vllm/blob/24bf1ef10180c6c773ac67ef722877e0f0b4ab22/docs/features/speculative_decoding/adaptive_verification.md",
      "note": "全局 survival probability 排序 + startup 形状成本画像；当前快照要求 FULL graph、支持 device-decided query length，排除 LoRA/PP。"
    }
  ],
  "draft-alignment": [
    {
      "title": "vLLM Speculators",
      "href": "https://github.com/vllm-project/speculators",
      "note": "公开草稿训练、模型与部署工程入口；训练权重、目标特征接口和实际 verifier 需配套。"
    },
    {
      "title": "DFlash author code",
      "href": "https://github.com/z-lab/dflash/tree/07ebd93db9f472af339b644bb70221ad8428328a",
      "note": "固定源码入口；原始 DFlash 与后续 DFlash2 需要分别匹配论文、模型与实现。"
    }
  ]
};

// Context-specific contributions for materials reused across several problems.
export const specDecRelevance: Record<string, Record<string, string>> = {
  "physical-budget": {
    "paper:ECHO": "批内候选深度与宽度竞争下的预算分配。",
    "paper:D3Tree": "条件生存率估计与 GEMM tile 对齐预算。",
    "paper:DSpark": "置信驱动验证预算及事后筛选的概率边界。",
    "paper:EVICT": "以测得的 MoE 验证代价评估候选边际收益。",
    "paper:HybridSpec": "利用早期路由信息估计实例相关验证成本。",
    "vllm#66612": "逻辑 K 的缩减必须传递到草稿物理 query 宽度。",
    "vllm-ascend#23808": "预算变长时需维持祖先闭合与执行图覆盖。",
    "paper:ForeSpark": "将联合预算决策前移至草稿生成前。"
  },
  "state-commit": {
    "paper:HybridSpec": "混合模型执行中的验证与状态恢复联合代价。",
    "sglang#34043": "缓存命中后恢复的卷积状态必须对应有效前缀。"
  },
  "history": {
    "sglang#34043": "相同文本前缀不保证物理缓存恢复的状态正确。"
  },
  "distributed": {
    "paper:EVICT": "MoE 验证平均代价模型是跨 rank 成本研究的对照，而非通信契约方案。",
    "paper:HybridSpec": "路由感知验证与多客户端统一长度的实验边界。"
  },
  "critical-path": {
    "paper:DSpark": "并行主干之后仍有顺序 Markov 精化开销。",
    "paper:EAGLE-3": "目标特征辅助候选仍有逐步草稿依赖。",
    "paper:DFlash": "并行块生成改变草稿关键路径。",
    "vllm-ascend#23657": "紧凑词表缩减每步 Markov 采样的实际工作量。",
    "paper:NanoSpec": "动态词表选择与访存改变 draft time。",
    "paper:Wavefront": "低秩投影和固定轮次并行因果精化改变依赖。"
  },
  "sampling-correctness": {
    "paper:Leviathan et al.": "线性精确推测采样的接受和残差纠正规则。",
    "paper:Block Verification": "合法替代验证规则及其分布保证。",
    "paper:DSpark": "Appendix A 给出事后候选选择的采样偏差边界。",
    "paper:ForeSpark": "草稿前控制与草稿后筛选的决策时机区别。",
    "vllm#70590": "状态化 logits processor 的候选行语义、示例与 GPU 功能测试。"
  },
  "tree-verification": {
    "paper:ECHO": "统一批树中节点深度与宽度的组织。",
    "paper:D3Tree": "节点生存率剪枝与硬件形状约束。",
    "paper:DSpark": "块并行提议的条件依赖及其对分叉的限制。",
    "paper:Leviathan et al.": "树扩展必须尊重标准精确采样的实际提议前提。",
    "paper:Block Verification": "固定候选条件下比较验证规则，而非混同拓扑收益。",
    "paper:JetSpec": "块内表示级因果训练改善候选排序，不等于逐实际分支条件化。",
    "vllm-ascend#23808": "祖先闭合的动态节点预算及 eager fallback。",
    "vllm#70590": "候选验证行还可能携带跨位置的采样约束；该文档及测试说明其具体语义。"
  },
  "draft-alignment": {
    "paper:DSpark": "Markov 条件化改善块内后续候选。",
    "paper:EAGLE-3": "多层目标特征与 training-time test 的训练对齐。",
    "paper:DFlash": "并行块草稿结构及目标特征注入。",
    "paper:NanoSpec": "动态词表改变提议表示与部署成本。",
    "paper:JetSpec": "因果表示训练、目标对齐与候选质量。",
    "vllm-ascend#23657": "严格递增 reduced-vocab 映射限定采样接口。",
    "vllm#66612": "缩短块宽可能改变候选质量，不能当作纯执行优化。",
    "paper:Wavefront": "低秩基础预测、因果精化与训练结构的联合影响。"
  }
};
