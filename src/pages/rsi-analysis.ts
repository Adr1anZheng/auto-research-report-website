import { getAclGraphAnalysisStats, getAclGraphRepositoryCounts, type AclGraphProblem } from "./aclgraph-analysis";
import { rsiKernelProblems } from "./rsi-kernel-analysis";
import { rsiSystemProblems, sweServe } from "./rsi-system-analysis";

export const rsiPath = "/topics/rsi";
export const rsiResearchCutoff = "2026-12-07";
export const rsinferRepository = "https://github.com/open-agent-infra/RSInfer";
const rsinferSnapshot = "fd37e72101adf871a2f284c20a73c6be84e196ba";
export const rsinferSource = `${rsinferRepository}/blob/${rsinferSnapshot}`;
const seisPdf = "https://arxiv.org/pdf/2610.04646v1";
const rsinferPdf = "https://arxiv.org/pdf/2612.05815v1";
const herschelPdf = "https://arxiv.org/pdf/2609.40247v1";
const engineTailorPdf = "https://arxiv.org/pdf/2611.37129v1";
const engramPdf = "https://arxiv.org/pdf/2603.21321v1";
const distServePdf = "https://www.usenix.org/system/files/osdi24-zhong-yinmin.pdf";
const kernelBenchPdf = "https://raw.githubusercontent.com/mlresearch/v267/main/assets/ouyang25a/ouyang25a.pdf";

export const rsiProblems: readonly AclGraphProblem[] = [
  {
    id: "diagnosis",
    index: 1,
    slug: "diagnosis",
    shortTitle: "从线上现象定位瓶颈",
    title: "真实流量暴露的瓶颈，怎样变成可验证的优化候选？",
    priorityBadge: "性能诊断",
    gap: {
      background: "在长短请求混合或 Prefill 与 Decode 争用资源时，服务工程师会遇到间歇性的 TTFT 或 TPOT 升高。GPU 利用率和平均吞吐可以提示异常，但无法定位是哪次排队、同步或算子执行阻塞了请求。持续采集高粒度设备时间线又会改变服务延迟，妨碍归因。",
      existingLimitations: "Herschel 在运行中按需采集 Python、运行时和设备活动，并让 Agent 在保留触发条件的受控环境里验证候选。KernelBench 提供算子级速度与正确性基准，可筛掉失败候选。两者测量的复现尺度不同，单算子变快能否改变请求关键路径，需要回到服务负载复核。",
      researchOpportunity: "固定请求到达顺序、模型、设备和并行策略，在同一批触发退化的轨迹上比较关闭探针、轻量探针与全栈探针。再分别重放原实现与候选，检查定位出的等待是否缩短、实际服务 TTFT 与 TPOT 是否改善，并量化探针对尾延迟的扰动。",
    },
    papers: [
      {
        id: "herschel",
        kind: "paper",
        paperId: "arxiv:2609.40247",
        arxivId: "2609.40247v1",
        title: "Herschel: Continuous Optimization of Production LLM Inference through On-Demand Profiling",
        authors: ["Luping Wang", "Weigao Chen", "Yifei Wu", "Yonghe Zhang", "Rui Zhang", "Wenchao Wu", "Jiyu Luo", "Haoran Geng", "Xin Yang", "Chen Cao", "Yuemin Wu", "Cheng Huang", "Guodong Yang", "Liping Zhang"],
        url: herschelPdf,
        venueOrYear: "2026",
        venueName: "",
        venueTier: "preprint",
        publicationStatus: "preprint",
        readDepth: "fulltext",
        summaryLine: "按需采集现网全栈时间线，保留触发工作负载，用 Agent 复现并验证引擎或算子改动。",
        problem: {
          scenario: "生产模型服务持续变化，偶发的长上下文或跨进程同步问题可能只在特定部署中出现。",
          existingGap: "常驻深度剖析开销较高，低粒度利用率指标又缺少张量形状、算子调用和跨进程依赖。",
          impact: "工程师难以确定应修改哪个执行路径，也难以在缩小部署后保留故障触发机制。",
        },
        method: {
          keyIdea: "Hprof 按需挂载并逐步补采证据，Analyzer 重建执行关系，Optimizer 在受控环境中实现和测试候选。",
          designPoints: [
            {
              title: "逐步扩大采集范围",
              challengeAddressed: "线上低开销与因果归因",
              mechanism: "先从选定进程和时窗采样，再按缺失的证据补采 Python 函数、张量形状、运行时调用或设备活动，恢复算子执行与跨进程依赖。",
            },
            {
              title: "复现后再灰度",
              challengeAddressed: "缩小部署时保留触发条件",
              mechanism: "在空闲或可回收加速卡上保留目标形状和依赖，测试正确性与服务性能。专家审阅后进入灰度，继续监测正确性和服务目标。",
            },
          ],
        },
        effectsAndLimits: {
          performanceSummary: "作者报告六个月约采集 17,000 条轨迹，约 23% 匹配至少一种低效模式。受控采集实验报告 TTFT 开销低于 0.5%、TPOT 开销低于 7%。",
          experimentalConditions: "图 6 在 NVIDIA H20 和 vLLM 0.29.0 上测试 Qwen3-32B TP2、Qwen3-235B-A22B TP8，BF16，输入 4K/8K、输出 512 token，并发 32/64。典型采集窗口为 30 秒。",
          limitations: "开销数值来自选定负载采集期间。生产轨迹按诊断需要采样，其中的匹配比例适用于已采集轨迹。候选发布保留专家审阅和灰度环节。",
          engineeringApplicability: "适合作为生产诊断与受控复现的参照。平台上的采集覆盖和探针扰动需要独立测量。",
        },
        evidenceRefs: [
          { refId: "H1", section: "§5 Hprof、§7 Optimizer", quoteExcerpt: "原文摘要转述。按需采集可附加到正在运行的进程。优化 Agent 在保留触发条件的环境验证修改，之后进入审阅与灰度。", metrics: ["通常 30 秒的采集窗口"], sourceUrl: herschelPdf },
          { refId: "H2", section: "§8.1 图 6、§8.2 生产观测", quoteExcerpt: "原文转述。受控测试与生产轨迹统计使用不同样本，分别说明采集开销和诊断覆盖。", metrics: ["TTFT <0.5%，TPOT <7% 采集开销", "六个月约 17,000 条轨迹，约 23% 匹配低效模式"], sourceUrl: herschelPdf },
        ],
      },
      {
        id: "kernelbench",
        kind: "paper",
        paperId: "arxiv:2502.10517",
        arxivId: "2502.10517",
        title: "KernelBench: Can LLMs Write Efficient GPU Kernels?",
        authors: ["Anne Ouyang", "Simon Guo", "Simran Arora", "Alex L. Zhang", "William Hu", "Christopher Ré", "Azalia Mirhoseini"],
        url: "https://proceedings.mlr.press/v267/ouyang25a.html",
        venueOrYear: "2025",
        venueName: "ICML 2025",
        venueTier: "ccf_a",
        publicationStatus: "accepted",
        readDepth: "fulltext",
        summaryLine: "用 PyTorch 参考实现同时验算数值与速度，给 GPU 算子生成提供可执行的评测。",
        problem: {
          scenario: "Agent 为算子或一组可融合运算生成 GPU kernel，候选会因设备架构、形状和精度得到不同结果。",
          existingGap: "只判断能否编译，或者只报告通过样本的加速比，都难以说明模型在任务集上的整体有效性。",
          impact: "局部性能搜索会高估可集成候选的比例，测试通过后仍需处理真实推理路径中的状态与约束。",
        },
        method: {
          keyIdea: "以 PyTorch 模块为输入和参考，在相同设备上自动比较生成实现的输出与执行时间。",
          designPoints: [
            { title: "从单算子到模型计算", challengeAddressed: "覆盖不同融合范围", mechanism: "250 个任务由 100 个单操作、100 个操作序列和 50 个模型计算任务组成。" },
            { title: "联合计分", challengeAddressed: "同时反映正确和更快", mechanism: "按规定形状和精度随机生成测试输入。以 fast₁ 统计输出合格且相对所选基线严格快于 1× 的任务比例。" },
          ],
        },
        effectsAndLimits: {
          performanceSummary: "论文的反馈实验展示运行、正确性和剖析信息可帮助部分生成模型改进。跨 GPU 对照显示同一批候选的 fast₁ 随设备变化。",
          experimentalConditions: "250 个 PyTorch 任务，逐题与参考结果核对并重复计时，论文分别对照 PyTorch eager 和 torch.compile。",
          limitations: "结论覆盖任务定义的输入形状和比较基线。集成后的端到端服务收益、缓存状态兼容及跨 rank 正确性需要补测。",
          engineeringApplicability: "可用于选定热点的候选筛选，随后在部署的同一 GPU、精度和实际形状分布上复评。",
        },
        evidenceRefs: [
          { refId: "K1", section: "§3.2–3.3 任务与计分", quoteExcerpt: "原文转述。fastₚ 是输出正确且速度超过阈值 p 的任务占比，速度和精度都以参考执行为基准。", metrics: ["250 项任务", "100 / 100 / 50 项三层分组"], sourceUrl: kernelBenchPdf },
          { refId: "K2", section: "§4–5 基线、硬件差异与反馈", quoteExcerpt: "原文转述。目标硬件、生成次数、反馈和性能基线都会改变统计结果。", metrics: [], sourceUrl: kernelBenchPdf },
        ],
      },
    ],
    prs: [],
  },
  {
    id: "live-state",
    index: 2,
    slug: "live-state",
    shortTitle: "热更新与状态兼容",
    title: "引擎运行中换代码时，哪些状态可以保留，哪些必须重建？",
    priorityBadge: "状态与执行图",
    gap: {
      background: "服务仍驻留模型权重、KV 页或专家映射时，维护者希望替换调度器、执行器或算子。重启要重新加载和预热，直接替换又可能留下旧的执行图或与新逻辑不相容的缓存。即使服务返回成功，状态解释错误也可能改变生成结果。",
      existingLimitations: "RSInfer 用微内核管理逻辑单元和长寿命状态单元，按依赖推导重载、重录图、排空或更大范围的动作。其 EPLB 修复把专家位置与权重共同保留。Mooncake PR 展示部分逻辑重载后可恢复缓存，适用条件取决于权重身份、布局和存储路径。",
      researchOpportunity: "对独立变更和组合变更分别记录状态世代、布局和内容校验。用 A → B → 撤回 A → 冷启 A 的对照，在冷、热两种缓存状态中核对输出、实际前缀命中、图重录和停顿时间，定位哪些兼容性可以在变更前检查。",
    },
    papers: [
      {
        id: "rsinfer-paper",
        kind: "paper",
        paperId: "arxiv:2612.05815",
        arxivId: "2612.05815v1",
        title: "RSInfer: Re-architecting LLM Serving Engines for Fast, Safe, and Accountable Self-Improvement",
        authors: ["Tianyuan Wu", "Wei Gao", "Ruibo Fan", "Chaokun Chang", "Hanfeng Lu", "Yuechen Tao", "Yinghao Yu", "Wei Wang"],
        url: rsinferPdf,
        venueOrYear: "2026",
        venueName: "",
        venueTier: "preprint",
        publicationStatus: "preprint",
        readDepth: "fulltext",
        summaryLine: "报告把在线修改开销、故障与回滚、冷启复验和留出服务负载分别量化，覆盖三套模型配置。",
        problem: {
          scenario: "Agent 在已启动的推理服务上连续试验调度、缓存和算子时，权重、通信组和执行图需要跨轮保持或重建。",
          existingGap: "重启会重复加载与预热。绕过依赖直接替换又可能执行旧图、使多卡运行到不同版本，或让残留状态掩盖初始化故障。",
          impact: "试验成本和错判会降低单位真机时间能够验收的优化量。",
        },
        method: {
          keyIdea: "核心控制单元生命周期。逻辑单元借助声明的依赖使用持久状态，事务按 GPU 绑定方式和状态身份生成计划，异步冷启复核可晋级版本。",
          designPoints: [
            { title: "按实际 GPU 绑定规划动作", challengeAddressed: "只重建受到变更影响的资源", mechanism: "区分实时读、绑定地址和固化值的依赖，选择逻辑重载、排空、重捕获图或更高一级的动作。多卡按同一运行世代提交。" },
            { title: "用状态身份约束回退与晋级", challengeAddressed: "捕获热态中被掩盖的错误", mechanism: "记录版本及状态身份，回退时按依赖处理 GPU 对象和缓存，在新实例中验证可晋级版本。" },
          ],
        },
        effectsAndLimits: {
          performanceSummary: "作者报告单卡代码及配置更新为 1.00–2.22 秒。4×SM100 的 DeepSeek-V4.1-Flash 实验记录 95 次变更，4 卡重录 16 个 CUDA Graph 桶的中位耗时为 5.18 秒。独立 256K AgentX 留出流量比启用前缀缓存的 DeepInfer 获得 +19.0% 至 +31.8% 输出吞吐。",
          experimentalConditions: "报告 §6 跨三个模型及 1–4 GPU。95 次记录来自约 4.2 小时的 DS4.1 实验，初次启动后零重启。留出轨迹排除了 85 个调优会话，并报告对照中 256/256 的贪心输出核验。",
          limitations: "更新耗时取决于动作级别和状态绑定，换权重与改代码须分别测量。安全结论覆盖有界 TLA+ 模型、故障注入、回放及报告中的 GPU 运行条件。",
          engineeringApplicability: "可将运行中试验、受保护的跨 rank 提交和独立冷启复核连接起来，并分别记录更新时延与服务收益。",
        },
        evidenceRefs: [
          { refId: "RI1", section: "§6.2 图 8、256K 留出轨迹", quoteExcerpt: "报告转述。新引擎在未参与调优的 AgentX 轨迹检验吞吐及输出，另测异步 AKA 找到的 Prefill 候选。", metrics: ["256K 留出，吞吐 +19.0%–31.8%", "贪心输出 256/256 一致"], sourceUrl: `${rsinferPdf}#page=16` },
          { refId: "RI2", section: "§6.3–6.4、图 10 与表 3", quoteExcerpt: "报告转述。Qwen3.8 运行中拦下 12 个有静默误差的候选内核，冷启另发现一个被预填缓冲区掩盖的故障。", metrics: ["4×SM100，重捕获中位 5.18 秒", "所记载冷启故障的图回放 0/355 通过"], sourceUrl: `${rsinferPdf}#page=18` },
          { refId: "RI3", section: "RSInfer 项目源代码", quoteExcerpt: "项目仓库提供单元架构、更新规格、试验和复现入口。", metrics: [], sourceUrl: rsinferRepository },
        ],
      },
    ],
    prs: [
      {
        id: "rsinfer-5",
        kind: "pr",
        prId: "github:open-agent-infra/RSInfer#5",
        repository: "open-agent-infra/RSInfer",
        number: 5,
        title: "Mooncake KV engine: worker host memory and Mooncake Store under the GPU radix cache",
        displayTitle: "为 GPU 前缀缓存接入可跨逻辑重载的主机缓存与 Mooncake Store",
        url: `${rsinferRepository}/pull/5`,
        state: "merged",
        mergedAt: "2026-11-30T14:40:31Z",
        vllmStatus: "not_verified_in_vllm",
        ascendApplicability: "cuda_specific_needs_port",
        ascendEvidence: "原 PR 的 CUDA 验证在 RTX 4090 D，依赖 CUDA 流和页锁定内存。昇腾上的异步拷贝、状态落盘与跨重载恢复仍待验证。",
        hardwareDependency: "CUDA · Mooncake",
        summaryLine: "将主机缓存放进独立状态单元。GPU 前缀缓存被清除后，仍可从主机或外置存储恢复检查点。",
        problem: "热改调度器或执行器可能清除 GPU radix 前缀缓存。原路径只能重新计算前缀，造成长输入请求的额外 Prefill。",
        optimization: "在 GPU radix 缓存下加入 worker 主机缓存 L2 和 Mooncake Store L3，以 KV 页加 GDN/SWA 槽状态为检查点。state.host_cache 独立持有池和客户端，设备拷贝经专用 CUDA 流，调度器对恢复中的请求暂缓放行并允许其他请求继续调度。",
        effectsAndLimits: {
          resultSummary: "作者报告在 RTX 4090 D 上重载 FCFS 策略及 PyTorch 执行器后，host cache、分配器和权重单元仍为 generation 1。L1 清空后可从 L2 恢复，冷启的实例可从 L3 恢复，所核对输出与基线一致。",
          experimentalConditions: "2026-11-30 合入 master，合入提交 fd37e721。GPU 测试使用 torch 2.11.0+cu128、Mooncake Transfer Engine 0.3.14 与实际 mooncake_master。热重载实录用 Qwen3.8-27B 架构的四层随机权重及四条请求，早于备份间隔改动。之后另行复验 GPU 缓存测试。",
          limitations: "功能默认关闭。原 PR 的 L3 键尚未区分 TP 分片，投机解码、DS1017 布局缺少端到端覆盖。原地替换同一路径的权重时要更新缓存命名空间。数据面 P/D 交接由后续 PR 处理。",
        },
        evidenceRefs: [
          { refId: "R5a", section: "PR #5 Design、Verification、Known limitations", quoteExcerpt: "原 PR 转述。检查点包含 KV 页和槽状态，按约定保留的状态单元可跨部分逻辑重载。", metrics: ["816 个 CPU 测试通过", "RTX 4090 D 上真实 Mooncake 的手动端到端测试通过"], sourceUrl: `${rsinferRepository}/pull/5` },
          { refId: "R5b", section: "HiCache 热更新实录", quoteExcerpt: "项目实验记录转述。L1 清除后用 L2 恢复，重启后可从 L3 恢复。验证记录有明确的模型和会话条件。", metrics: ["被保留单元的 generation 为 1"], sourceUrl: `${rsinferSource}/doc/rsi/2026-11-27-hicache-on-a-live-engine.md` },
        ],
      },
    ],
  },
  {
    id: "distributed-update",
    index: 3,
    slug: "distributed-update",
    shortTitle: "多 rank 提交与回滚",
    title: "部分 worker 失败时，怎样避免新旧引擎版本同时处理请求？",
    priorityBadge: "分布式变更",
    gap: {
      background: "调度器和多个 worker 共同执行一次生成请求。更新期间如果编译未收尾、协调者失联或某个 rank 缺少确认，其他 worker 可能已经换到新接口或新布局。此时提前恢复流量，会把暂时的不一致暴露到请求执行中。",
      existingLimitations: "RSInfer 用安全点同步在途工作，持久化提交决定，收齐参与者确认后再放流量。决定已提交但回执不齐时，控制面冻结后续变更，规格记录的恢复路径为整体重启。项目报告 43 组有界 TLA+ 配置及 59 项 Python 回放与契约测试通过，真实设备故障、网络分区与请求级一致性仍需要部署环境验证。",
      researchOpportunity: "围绕 Prepare、Execute 和 Commit 分别注入超时、迟到确认和 worker 退出。在真实多 rank 服务中同时检查每个 rank 的版本回执、GPU 在途任务、变更后的输出和重新放流量时间。保留同配置无故障对照，验证故障引发的是暂停、回滚还是恢复。",
    },
    papers: [],
    prs: [
      {
        id: "rsinfer-3",
        kind: "pr",
        prId: "github:open-agent-infra/RSInfer#3",
        repository: "open-agent-infra/RSInfer",
        number: 3,
        title: "Fix participant lease check during sliced prepare",
        displayTitle: "在分片准备的安全点检查协调者租约",
        url: `${rsinferRepository}/pull/3`,
        state: "merged",
        mergedAt: "2026-11-27T08:08:25Z",
        vllmStatus: "not_verified_in_vllm",
        ascendApplicability: "unverified",
        ascendEvidence: "修复在控制面的参与者与协调者状态机，公开回归使用 Linux x86_64 CPU。设备相关的安全点和原生 NPU 故障恢复仍待验证。",
        hardwareDependency: "Linux · CPU 验证",
        summaryLine: "先消费续租消息再检查是否失联，避免慢分片误退，也避免每个分片无条件延长失联判定。",
        problem: "分片 Prepare 原来按每段执行时长延长租约。协调者退出后，参与者可能仍继续推进准备，延迟撤回并释放资源。",
        optimization: "循环先读取排队的 KeepAlive，再于 tick 开头检查租约，然后尝试下一分片。去掉按分片时长无条件延长租约的逻辑，并补两类回归测试，覆盖有续租时长分片完成与无续租时撤回。",
        effectsAndLimits: {
          resultSummary: "PR 报告协调者故障用例 5/5 次在约 1.5 秒、19/200 分片处撤回，修改前约 11.3 秒、196–200 分片。",
          experimentalConditions: "合入 master，提交 553bc103。Linux x86_64、torch 2.11.0+cpu。用例租约 1 秒，每分片约 50 ms。",
          limitations: "租约在推进下一分片前检查，单个长分片的执行时间仍影响发现延迟。公开结果为状态机回归。",
        },
        evidenceRefs: [
          { refId: "R3", section: "PR #3 Root Cause、Changes、Verification", quoteExcerpt: "原 PR 转述。推进准备前先处理可达的续租，再判断协调者是否失联。", metrics: ["19/200 分片处撤回，5/5 次", "43 组 TLC 配置、59 个回放与契约测试通过"], sourceUrl: `${rsinferRepository}/pull/3` },
        ],
      },
      {
        id: "rsinfer-4",
        kind: "pr",
        prId: "github:open-agent-infra/RSInfer#4",
        repository: "open-agent-infra/RSInfer",
        number: 4,
        title: "Fix compiler cleanup when a worker dies during a build",
        displayTitle: "在 worker 退出时清理原生扩展编译进程",
        url: `${rsinferRepository}/pull/4`,
        state: "merged",
        mergedAt: "2026-11-27T08:44:35Z",
        vllmStatus: "not_verified_in_vllm",
        ascendApplicability: "unverified",
        ascendEvidence: "依据 Linux 父进程退出信号与会话清理行为。公开测试关注构建进程生命周期，昇腾工具链及设备资源回收需单独验证。",
        hardwareDependency: "Linux · 进程清理",
        summaryLine: "构建进程收到退出信号后主动清理自身会话，减少 worker 崩溃时遗留编译进程的风险。",
        problem: "热更新在后台编译原生扩展期间，worker 被结束。构建负责人收到 SIGTERM 时原父进程仍可见，原清理检查可能跳过它的会话，留下独立进程组里的编译器。",
        optimization: "让构建负责人记住 SIGTERM，并对其持有的会话应用已有的宽限期和强制清理。新增父进程仍可见时送达信号的回归测试，复用原 worker 退出场景。",
        effectsAndLimits: {
          resultSummary: "修改后 Linux 构建步骤的七个测试全部通过，清理断言使用原有 10 秒上限。作者同时报告形式化套件通过。",
          experimentalConditions: "合入 master，提交 c7a1947e。Linux 进程生命周期回归，覆盖真实 worker 退出和提前收到 SIGTERM。",
          limitations: "实测覆盖构建会话的清理。编译、重录图与回滚对在线请求的综合影响有待原生服务压测。",
        },
        evidenceRefs: [
          { refId: "R4", section: "PR #4 复现、变更与回归", quoteExcerpt: "原 PR 转述。构建负责人持有自己的会话，收到 SIGTERM 即触发对该会话的清理。", metrics: ["Linux 7 个构建步骤测试通过", "清理断言上限 10 秒"], sourceUrl: `${rsinferRepository}/pull/4` },
        ],
      },
    ],
  },
  {
    id: "acceptance",
    index: 4,
    slug: "acceptance",
    shortTitle: "正确性与服务验收",
    title: "候选跑得更快，怎样判断它可以成为下一轮基线？",
    priorityBadge: "独立对照",
    gap: {
      background: "当 Agent 反复使用固定输出长度或少量单请求来选择候选时，忽略 EOS、改变有效计算范围，或让某类用户多排队，都可能换来更好的分数。受影响的是实际请求的输出语义、首个 token 等待与持续生成速度。",
      existingLimitations: "SEIS 以生成任务和代码审计发现遗漏。EngineTailor 的受保护验收覆盖目标内的端到端路径，SWE-Serve 量化了服务测试对补丁的筛选。DistServe 将 TTFT、TPOT 与 Goodput 关联。各项验证分别覆盖不同的输出、状态和服务行为。",
      researchOpportunity: "将验收放到候选修改范围外，固定 workload 和计时窗口，交替复测基线与候选。校验 EOS、不同批形状下的数值、相同问题的语义正确数与差值，再比较 Goodput 及长短请求各自的 P95 TTFT、P95 TPOT 和达标率。",
    },
    papers: [
      sweServe,
      {
        id: "distserve",
        kind: "paper",
        paperId: "arxiv:2401.09670",
        arxivId: "2401.09670",
        title: "DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving",
        authors: ["Yinmin Zhong", "Shengyu Liu", "Junda Chen", "Jianbo Hu", "Yibo Zhu", "Xuanzhe Liu", "Xin Jin", "Hao Zhang"],
        url: "https://www.usenix.org/conference/osdi24/presentation/zhong-yinmin",
        venueOrYear: "2024",
        venueName: "OSDI 2024",
        venueTier: "ccf_a",
        publicationStatus: "accepted",
        readDepth: "fulltext",
        summaryLine: "以 TTFT、TPOT 和达标比例约束服务能力，说明吞吐改善需要回到请求级 SLO 衡量。",
        problem: {
          scenario: "Prefill 和 Decode 同批混跑，长提示词的计算可能挤占正在生成的请求。",
          existingGap: "仅以 token/s 评估时，难以看出吞吐增加是否让首 token 或逐 token 延迟超出应用约束。",
          impact: "看似高负载吞吐的配置，可能在延迟预算内承接较少请求。",
        },
        method: {
          keyIdea: "分别部署 Prefill 与 Decode，按各自延迟目标和资源需求规划并行，在考虑 KV 传输的条件下提高每 GPU Goodput。",
          designPoints: [
            { title: "按服务目标定容量", challengeAddressed: "首 token 和生成速度的要求不同", mechanism: "用 TTFT 和 TPOT 判断请求是否达标，在满足指定达标比例的前提下求可支持的请求速率。" },
            { title: "把 KV 传输纳入放置", challengeAddressed: "拆分阶段引入状态交接", mechanism: "按集群网络条件为两个阶段选择并行与放置，减少跨带宽受限链路的交接开销。" },
          ],
        },
        effectsAndLimits: {
          performanceSummary: "相对论文选取的系统基线，作者报告在维持超过 90% 请求满足延迟约束时，最高支持 7.4× 请求量，另一对照下可承受最多 12.6× 更严格的 SLO。",
          experimentalConditions: "OSDI 2024 §6 的不同模型、工作负载和服务目标对照。不同增益对应各自的运行点。",
          limitations: "收益受请求分布、GPU 配置、并行方案及 KV 传输成本影响。论文关注服务架构与 Goodput，候选的自进化验证仍需额外流程。",
          engineeringApplicability: "可借鉴联合延迟目标与达标率衡量方式，评价 Agent 生成的内核、调度或缓存改动。",
        },
        evidenceRefs: [
          { refId: "D1", section: "§2.1、§3 服务指标与目标", quoteExcerpt: "原文转述。应用分别设置首 token 与每输出 token 延迟目标，满足目标的请求比例约束可承载速率。", metrics: ["TTFT、TPOT、SLO attainment、每 GPU Goodput"], sourceUrl: distServePdf },
          { refId: "D2", section: "§6 评测及原文摘要", quoteExcerpt: "原文转述。增加请求速率与收紧服务目标分别评测，摘要列出的倍数是不同实验中的最大值。", metrics: ["最高 7.4× 请求量或 12.6× 更严格 SLO", "超过 90% 请求满足延迟约束"], sourceUrl: "https://www.usenix.org/conference/osdi24/presentation/zhong-yinmin" },
        ],
      },
    ],
    prs: [
      {
        id: "sglang-50148",
        kind: "pr",
        prId: "github:sgl-project/sglang#50148",
        repository: "sgl-project/sglang",
        number: 50148,
        title: "[Fix] batch_invariant_ops: Do not choose the matmul kernel by a.is_contiguous()",
        displayTitle: "让确定性推理的矩阵乘内核选择独立于批大小",
        url: "https://github.com/sgl-project/sglang/pull/50148",
        state: "open",
        vllmStatus: "open_pr",
        ascendApplicability: "cuda_specific_needs_port",
        ascendEvidence: "原 PR 是 SGLang 的 CUDA/DeepGEMM 路径，GB200 结果的内核选择与舍入行为有硬件条件。昇腾可按同样的变批量方法独立测试。",
        hardwareDependency: "CUDA · GB200 验证",
        summaryLine: "同一请求单跑或合批可得到相同 token、不同 logprobs。PR 通过固定内核选择修复所测路径。",
        problem: "确定性模式下，Mamba-1 的列切片只有一行时会通过连续性判定，多行时可能转用另一内核。两条路径加 bias 的舍入顺序不同，相同请求随批大小改变 logprobs。",
        optimization: "从 DeepGEMM 选择条件移除输入连续性，把需要的连续化拷贝放进选定内核的分支，配套检查列切片在多种行数下的分派与输出。",
        effectsAndLimits: {
          resultSummary: "作者报告修复后，同一请求独跑或作为四请求批的一员，16 个位置的全部 logprobs 一致。修前后贪心 token 均一致，可见该回归需要比对数值。",
          experimentalConditions: "2026-12-01 核验时 PR 开放。作者在 GB200 上测 state-spaces/mamba-130m-hf、BF16、32 输入和 16 贪心输出 token，每位置比较 50,280 个 logprobs，覆盖 eager 与 CUDA Graph。",
          limitations: "公开验证针对确定性模式、切片布局和特定内核。非连续输入可能引入拷贝，实际性能尚待测量。",
        },
        evidenceRefs: [
          { refId: "S1", section: "PR #50148 Motivation、Tests、Accuracy Tests", quoteExcerpt: "原 PR 转述。改变批大小可使旧实现切换舍入路径，而贪心 token 对该用例的变化不敏感。", metrics: ["GB200，1/4 并批对照", "16 个位置 × 每位置 50,280 个 logprobs"], sourceUrl: "https://github.com/sgl-project/sglang/pull/50148" },
          { refId: "S2", section: "Issue #50138 触发条件与原始观测", quoteExcerpt: "原 Issue 转述。Mamba-1 受影响路径是带偏置矩阵乘，比较同一请求单跑与合批。", metrics: [], sourceUrl: "https://github.com/sgl-project/sglang/issues/50138" },
        ],
      },
    ],
  },
  {
    id: "inheritance",
    index: 5,
    slug: "inheritance",
    shortTitle: "跨轮继承与迁移",
    title: "上一轮的代码和试验结论，如何在下一轮继续发挥作用？",
    priorityBadge: "多轮演化",
    gap: {
      background: "一个融合算子提速可能把瓶颈移到调度或 KV 管理，或使先前不划算的推测解码产生净收益。新的 Agent 会话需要知道旧代码用了哪些假设、哪些尝试失败，以及更换设备或负载后哪些结论要重测。",
      existingLimitations: "SEIS 在同一目标内继承代码和报告，并实验性地交换分支方案。Engram 保存试验原件并提炼失败原因。EngineTailor 进一步把候选和适用条件带到新目标，使用目的端的独立验收。迁移仍可能因为依赖、数值合同或瓶颈变化而失败。",
      researchOpportunity: "在固定候选验证次数和计算预算下，对比独立尝试、仅继承代码、同时继承报告，以及跨分支择优集成。保留失败候选的适用条件，比较独立验收通过量、首次通过的时间和换负载后的收益。",
    },
    papers: [
      {
        id: "seis",
        kind: "paper",
        paperId: "arxiv:2610.04646",
        arxivId: "2610.04646v1",
        title: "SEIS: Self-Evolving Inference Systems",
        authors: ["Zhen Xu", "Jingyu Liu", "Zongze Li", "Tahseen Rabbani", "Ce Zhang"],
        url: seisPdf,
        venueOrYear: "2026",
        venueName: "",
        venueTier: "preprint",
        publicationStatus: "preprint",
        readDepth: "fulltext",
        summaryLine: "Agent 在多轮继承与分支交换中改写 mini-sglang，在 H100 单请求条件下报告 3.27× 吞吐。",
        problem: {
          scenario: "推理引擎的算子、运行时、KV 管理与解码策略相互影响，局部变更会移动系统瓶颈。",
          existingGap: "独立会话要重新摸索此前已经定位的瓶颈，也无法直接建立在上一轮的中间实现上。",
          impact: "跨算子、状态与执行路径的组合收益难以在单次尝试里发现或保留。",
        },
        method: {
          keyIdea: "在每条实验链内用固定 Agent 迭代代码与报告。开发评测决定代码能否继承，事后验证用独立任务观察结果。",
          designPoints: [
            { title: "继承与选择性同步", challengeAddressed: "保留前序工作并吸收其他分支进展", mechanism: "比较独立首轮参考、链内继续及定期跨链同步。每轮有私有 worktree、时间上限、开发负载和评分器，跨链由 Agent 决定采纳内容。" },
            { title: "跨层组合", challengeAddressed: "使普通解码和草稿验证共享优化", mechanism: "改进 INT8 运算、算子融合、执行路径和缓存管理，再集成基于 prompt lookup 的推测解码策略。" },
            { title: "评测覆盖生成路径", challengeAddressed: "防止只改善开发分数", mechanism: "开发阶段核验困惑度、平均 KL、argmax 一致性与正常终止，保留自然长度及下游任务做事后验证。作者另对全词表计算等行为进行审计。" },
          ],
        },
        effectsAndLimits: {
          performanceSummary: "100 条自然长度请求的中位吞吐从 594 升到 1,942 tok/s，约 3.27×。同条件关闭推测解码仍为 3.08×。GSM8K 从 379/660 到 386/660，+1.06 个百分点。检索从 238/270 到 237/270，−0.37 个百分点。",
          experimentalConditions: "主实验是 NVIDIA H100 80GB 上的 Qwen3-0.6B、mini-sglang 单请求贪心解码。自然长度吞吐重复三次。最佳引擎按开发分数选出，生产引擎对照也在开发集选配置。",
          limitations: "3.27× 对应单请求负载与原始 mini-sglang。论文的并发服务、模型和任务覆盖有限。§6 记录了早期候选的 EOS 与部分词表问题，最终最佳实现经审计保留完整输出头。",
          engineeringApplicability: "可借鉴会话继承、分支合并和独立生成复核。多租户 SLO 和在线状态切换需由服务实验给出证据。",
        },
        evidenceRefs: [
          { refId: "E1", section: "§3.2–3.4、图 2、§5", quoteExcerpt: "原文转述。报告和代码沿会话继承，定期同步允许择优集成。开发检查通过的版本有时会保留，即使该轮测速下降。", metrics: ["Qwen 主实验 24 条链、480 个会话", "单会话时限 2 小时"], sourceUrl: `${seisPdf}#page=4` },
          { refId: "E2", section: "图 1、图 3、§4.1 与附录 E", quoteExcerpt: "原文转述。自然长度测速与下游准确率是事后验证，推测解码的贡献在相同请求上做消融。", metrics: ["594 → 1,942 tok/s，3 次重复的中位数", "GSM8K 379/660 → 386/660，检索 238/270 → 237/270"], sourceUrl: `${seisPdf}#page=6` },
          { refId: "E3", section: "§6 与附录 F 评测盲区", quoteExcerpt: "原文转述。改动可以通过当时的计分，同时改变终止或词表覆盖。作者补上生成检查，并审计最终路径。", metrics: [], sourceUrl: `${seisPdf}#page=9` },
        ],
      },
      {
        id: "enginetailor",
        kind: "paper",
        paperId: "arxiv:2611.37129",
        arxivId: "2611.37129v1",
        title: "EngineTailor: Minimal Complete Inference Engines for Agent-Driven Optimization",
        authors: ["Haiyan Qin", "Rui Wan", "Jinchen Han", "Shulin Zeng", "Guohao Dai", "Yu Wang", "Wang Kang"],
        url: engineTailorPdf,
        venueOrYear: "2026",
        venueName: "DAI 2026",
        venueTier: "peer_reviewed",
        publicationStatus: "accepted",
        readDepth: "fulltext",
        summaryLine: "为模型、设备和负载提供最小完整引擎。受保护的独立验收约束多轮改动，迁移到新目标时重新验证。",
        problem: {
          scenario: "Agent 在大型引擎里优化某一模型及设备时，需要看清执行路径与测试接口。跨目标复用还要处理精度、硬件与负载差异。",
          existingGap: "只检索可编辑的代码片段，难以推导实现对整条目标执行路径的影响。原环境的通过记录也无法直接推及新目标。",
          impact: "优化任务容易停在局部修改，或把原条件下成立的结果误当作可直接部署的收益。",
        },
        method: {
          keyIdea: "每个模型、设备和负载组合从冻结的最小完整引擎出发，保留执行、状态、剖析与端到端验证入口。可运行实现连同适用条件跨目标传播。",
          designPoints: [
            { title: "按目标约束搜索空间", challengeAddressed: "让优化任务沿实测瓶颈推进", mechanism: "Manager 根据剖析结果选择任务，给新 Worker 指定允许修改的路径、预算和验收条件。各目标预先注册引擎、工作负载与对照。" },
            { title: "受保护的独立验证", challengeAddressed: "同时发现输出偏差和服务集成回退", mechanism: "独立重放候选，再按目标的精度和端到端要求决定是否进入引擎。报告用已知损坏实现校准 Qwen 逐位置的 teacher-forced 验收。" },
            { title: "实现随适用条件迁移", challengeAddressed: "复用版本时保留来由和边界", mechanism: "共享通过的可运行实现、依赖和验证记录。固定图边界、GQA 等方案由接收目标独立复测，失败原因同样归档。" },
          ],
        },
        effectsAndLimits: {
          performanceSummary: "Qwen3-4B/SM100 的固定图边界在 c16 重新验收后，吞吐从 3,078.6 到 4,654.8 tok/s（+51.2%）。另一组 BF16 试验先将单请求生成延迟对齐到不慢于 SGLang，之后 EngineTailor 的 64/128/256 输入 token Prefill 相对自身上轮加速 3.10–4.05×。SGLang 的五次直接尝试均未进入默认路径。",
          experimentalConditions: "七个预注册目标覆盖 LLM、VLA 与交互式世界模型，其中四个面向边缘设备。Qwen3-4B/SM100 启动后的引擎修改由 Agent 完成，Wall-OSS/Thor 由人设定试验后交给 Agent，其他五个目标含人工协助。",
          limitations: "同目标的 c16 迁移、短 Prefill 改写和跨引擎对照各有基线。Llama-3.1-8B/SM100 的 c16 端点仍比 SGLang 低 16.9%。论文中的验收覆盖注册工作负载，VLA 核验包含单个动作块。",
          engineeringApplicability: "可用于同类硬件、模型或负载间的候选复用。每次移植应绑定新的模型、设备、负载与正确性准则。",
        },
        evidenceRefs: [
          { refId: "T1", section: "§3.3 与 §4.1，任务、验收和人工参与", quoteExcerpt: "原文转述。按目标冻结可运行起点，由 Manager 分配任务，再为 Worker 的结果独立执行验收。", metrics: ["7 个预注册目标，3 种运行方式"], sourceUrl: "https://arxiv.org/html/2611.37129v1#S3.SS3" },
          { refId: "T2", section: "§4.2–4.3、表 3–4，目标与基线对照", quoteExcerpt: "原文转述。匹配单请求生成性能后统计后续 Prefill 试验收益。此前达到匹配性能所用预算单列。", metrics: ["5 次直接 SGLang 尝试均未被接受", "64/128/256 输入 token Prefill 3.10–4.05×"], sourceUrl: "https://arxiv.org/html/2611.37129v1#S4.SS2" },
          { refId: "T3", section: "§4.4、图 3–4，完整性检查、验收准则与条件复用", quoteExcerpt: "原文转述。独立算子提速可能无法捕获到图里，逐位置校验可检出已知损坏实现。固定图边界在新的 Qwen 负载重新验收。", metrics: ["Qwen3-4B / SM100 / 并发 16", "3,078.6 → 4,654.8 tok/s（+51.2%）"], sourceUrl: "https://arxiv.org/html/2611.37129v1#S4.SS4" },
          { refId: "T4", section: "作者公开的目标引擎与复现代码", quoteExcerpt: "仓库提供各目标运行入口、配置和对应结果。", metrics: [], sourceUrl: "https://github.com/qhy991/EngineTailor" },
        ],
      },
      {
        id: "engram",
        kind: "paper",
        paperId: "arxiv:2603.21321",
        arxivId: "2603.21321v1",
        title: "Improving Coherence and Persistence in Agentic AI for System Optimization",
        authors: ["Pantea Karimi", "Kimia Noorbakhsh", "Mohammad Alizadeh", "Hari Balakrishnan"],
        url: engramPdf,
        venueOrYear: "2026",
        venueName: "ACM CAIS 2026",
        venueTier: "peer_reviewed",
        publicationStatus: "accepted",
        readDepth: "fulltext",
        summaryLine: "Engram 把代码、日志和结果存进实验档案，再用简短研究摘要向后续会话传递假设与失败原因。",
        problem: {
          scenario: "优化系统启发式需要连续多轮验证假设，某些改进需要同时改变多个策略决定。",
          existingGap: "独立会话容易重复前序无效试验。单一长上下文难以持续关注早期证据和任务约束。",
          impact: "即使传递了最好代码，后续会话仍可能丢失约束、失败原因和可以继续推进的路径。",
        },
        method: {
          keyIdea: "每轮使用新上下文，读精炼的 Research Digest，按需查持久 Archive 中的完整实验材料。",
          designPoints: [
            { title: "档案保存可回查的实验", challengeAddressed: "保留结论的证据", mechanism: "归档每次运行的代码、日志和分数，供后继 Agent 回到实验条件和原件。" },
            { title: "交接摘要保留推理过程", challengeAddressed: "让继承含有为什么", mechanism: "记录对系统机制的理解、失败诊断和未验证方向，用紧凑摘要在新会话恢复研究。" },
          ],
        },
        effectsAndLimits: {
          performanceSummary: "论文在多云组播、LLM 请求路由与数据库中的 KV 复用等案例评估该方式。LLM 路由案例中，产生考虑 Prefill、Decode 争用和内存余量的策略。",
          experimentalConditions: "请求路由案例使用模拟的分布式服务和固定仿真预算，对照人写策略及其他 Agent 搜索方法。详见 §4.2。",
          limitations: "这些结果覆盖所选系统与仿真尺度。Archive 与 Digest 的实际价值取决于记录质量、评测与新环境的可比性。",
          engineeringApplicability: "可用于引擎优化会话交接，将代码和证据一起继承，并给负面结果附上适用条件。",
        },
        evidenceRefs: [
          { refId: "M1", section: "§3.1–3.2 Engram 设计和会话交接", quoteExcerpt: "原文转述。记录同时保留原件和简明判断，后续会话使用新上下文加载判断并按需回看原件。", metrics: [], sourceUrl: engramPdf },
          { refId: "M2", section: "§4.2 LLM 请求路由", quoteExcerpt: "原文转述。路由策略考虑长短负载下的 Prefill/Decode 干扰和缓存压力，在模拟环境内评估。", metrics: [], sourceUrl: `${engramPdf}#page=7` },
          { refId: "M3", section: "ACM CAIS 2026 录用列表", quoteExcerpt: "会议页面列出该项工作及四位作者。", metrics: [], sourceUrl: "https://www.caisconf.org/program/2026/papers" },
        ],
      },
    ],
    prs: [],
  },
  ...rsiKernelProblems,
  ...rsiSystemProblems,
];

export const rsiStats = getAclGraphAnalysisStats(rsiProblems);
export const rsiRepositoryCounts: Readonly<Record<string, number>> = getAclGraphRepositoryCounts(rsiProblems);

export function rsiAnalysisPath(problem?: string, card?: string): string {
  const query = new URLSearchParams({ view: "analysis" });
  if (problem) query.set("problem", problem);
  if (card) query.set("card", card);
  return `${rsiPath}?${query}`;
}
