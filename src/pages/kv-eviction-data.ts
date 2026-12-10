import type { AclGraphProblem } from "./aclgraph-analysis";
import { KV_PREFIX_PAPERS, KV_PREEMPTION_PAPERS, KV_RECOVERY_PAPERS } from "./kv-eviction-papers";

export const KV_EVICTION_TITLE = "KV 缓存驱逐";
export const KV_EVICTION_PATH = "/topics/kv-eviction";
export const KV_EVICTION_DESCRIPTION = "从请求准入到下一轮 Decode，追踪 vLLM 与 SGLang 如何分配 KV、回收闲置前缀，以及何时暂停运行请求。";

const vllm = "https://github.com/vllm-project/vllm";
const sglang = "https://github.com/sgl-project/sglang";
const vllmSha = "e634a0db6740950448dad3d682c399db26d175e2";
const sglangSha = "5bd6a3dd0c7dc0cfe5635fa03a727c4dc6a40f34";
const vCore = `${vllm}/blob/${vllmSha}/vllm/v1/core`;
const sRuntime = `${sglang}/blob/${sglangSha}/python/sglang/srt`;
const pagedAttention = "https://arxiv.org/html/2309.06180v1";
const radixAttention = "https://arxiv.org/html/2312.07104v2";
const rustTreePr = `${sglang}/pull/39627`;
const watermarkPr = `${vllm}/pull/44594`;

export const KV_EVICTION_SOURCES = {
  vllmCommit: `${vllm}/commit/${vllmSha}`,
  vllmArrival: `${vCore}/sched/scheduler.py#L3316-L3340`,
  vllmWaiting: `${vCore}/sched/scheduler.py#L1540-L1569`,
  vllmRunning: `${vCore}/sched/scheduler.py#L923-L1026`,
  vllmPool: `${vCore}/block_pool.py#L673-L711`,
  vllmTouch: `${vCore}/block_pool.py#L757-L797`,
  vllmBudget: `${vCore}/kv_cache_manager.py#L566-L671`,
  vllmPreempt: `${vCore}/sched/scheduler.py#L1927-L1972`,
  sglangCommit: `${sglang}/commit/${sglangSha}`,
  sglangArrival: `${sRuntime}/managers/scheduler.py#L4367-L4396`,
  sglangAdmission: `${sRuntime}/managers/schedule_policy.py#L2145-L2180`,
  sglangExtend: `${sRuntime}/mem_cache/allocation.py#L217-L265`,
  sglangCapacity: `${sRuntime}/mem_cache/capacity.py#L178-L193`,
  sglangRetract: `${sRuntime}/managers/scheduler.py#L5737-L5835`,
  sglangTree: `${sRuntime}/mem_cache/unified_radix_cache.py#L933-L978`,
} as const;
const source = KV_EVICTION_SOURCES;

export const KV_EVICTION_PROBLEMS: AclGraphProblem[] = [
  {
    id: "prefix", index: 1, slug: "prefix-eviction", shortTitle: "闲置前缀何时失效",
    title: "同一块 KV 何时还能命中，何时会被重新分配？", priorityBadge: "前缀复用",
    gap: {
      background: "多轮对话结束后，已计算前缀可暂留在 GPU 池。给定当前空闲槽位、可回收前缀和下轮需求，调度器要决定是否回收无引用的前缀、要回收哪些。回收能腾出本轮空间，也可能增加未来 prefill 的计算量和首 token 等待。",
      existingLimitations: "vLLM 将无引用的缓存块纳入空闲块队列，被取走重分配时移除旧哈希。SGLang 将可驱逐的树节点纳入预算，分配或容量检查可按缺口驱逐。现有研究还从请求类别的重用时间分布、对话是否可能续写两方面改进淘汰顺序，收益取决于负载结构和容量。",
      researchOpportunity: "保持请求流、KV 容量和输出长度分布一致，只改变共享前缀的重用间隔。对齐每轮的未缓存空闲量、前缀驱逐量和实际命中 token，再比较增量 prefill 计算与 P99 TTFT。以相同预算比较替换策略时，记录驱逐循环自身的 CPU 开销。",
    },
    papers: [{
      id: "paper-radixattention", kind: "paper", paperId: "arxiv:2312.07104", arxivId: "2312.07104",
      title: "SGLang: Efficient Execution of Structured Language Model Programs", url: radixAttention,
      authors: ["Lianmin Zheng", "Liangsheng Yin", "Zhiqiang Xie", "Chuyue Sun", "Jeff Huang", "Cody Hao Yu", "Shiyi Cao", "Christos Kozyrakis", "Ion Stoica", "Joseph E. Gonzalez", "Clark Barrett", "Ying Sheng"],
      venueOrYear: "2024", venueName: "NeurIPS", venueTier: "top_venue", publicationStatus: "accepted", readDepth: "sections",
      summaryLine: "用基数树保留跨请求共享的前缀，并在容量不足时优先回收无活跃引用的叶节点。",
      problem: { scenario: "多轮对话、共享示例和分支生成反复使用共同历史。", existingGap: "逐请求释放或重算会丢失复用机会，保留所有前缀又会挤占执行空间。", impact: "缓存命中决定需要重算多少 prompt token，也影响可并行的请求数量。" },
      method: { keyIdea: "把逻辑前缀放在基数树，物理 KV 与运行请求共享内存池。", designPoints: [
        { title: "匹配与保护", challengeAddressed: "多个请求可能共享同一段历史。", mechanism: "匹配最长公共前缀，节点维护运行引用计数。" },
        { title: "叶节点驱逐", challengeAddressed: "压力上升时需要释放空间并尽量保留共享祖先。", mechanism: "论文原型按 LRU 回收无引用叶节点，父节点变成叶节点后再参与选择。" },
      ] },
      effectsAndLimits: { performanceSummary: "论文展示了跨会话、分支请求中的插入、匹配和驱逐，并用消融分解缓存复用和缓存感知调度的贡献。", experimentalConditions: "论文 §6 使用 Llama-2 等模型，主要实验为 NVIDIA A10G，包含多轮对话等共享前缀负载。", limitations: "端到端结果同时受缓存命中、并行和约束解码等因素影响。", engineeringApplicability: "当前 SGLang 将容量检查接到分配器和可选缓存组件，具体触发点见固定版本代码。" },
      evidenceRefs: [
        { refId: "radix-policy", section: "§3 与图 3", quoteExcerpt: "摘要：共享祖先可继续复用，无引用叶节点可在压力下回收。", metrics: [], sourceUrl: `${radixAttention}#S3` },
        { refId: "radix-ablation", section: "§6.1 与 §6.3", quoteExcerpt: "摘要：消融区分了是否启用 KV 复用及缓存感知调度。", metrics: ["程序吞吐", "前缀缓存命中率"], sourceUrl: `${radixAttention}#S6.SS3` },
      ],
    }, ...KV_PREFIX_PAPERS],
    prs: [{
      id: "pr-sglang-39627", kind: "pr", prId: "sgl-project/sglang#39627", repository: "sgl-project/sglang", number: 39627,
      title: "[Radix Cache] Sync Rust TreeCore and make it the default", displayTitle: "同步 Rust TreeCore 并设为默认后端", url: rustTreePr,
      state: "merged", mergedAt: "2026-09-29", vllmStatus: "merged_core", ascendApplicability: "unverified",
      ascendEvidence: "PR 核查重点为 NVIDIA CI 和 CPU 差分测试。", hardwareDependency: "涉及 CPU 树后端和 Python 控制器；GPU 验证以 NVIDIA 为主。",
      summaryLine: "将 Rust 设为默认树后端，并核对各缓存组件的锁定与驱逐行为是否与 Python 后端一致。",
      problem: "在混合缓存中，释放滑窗注意力（SWA）组件的锁时，同一前缀下其他仍在使用的组件必须保持锁定。默认切换前需要确认两个后端都遵守这一约定，否则驱逐可能回收请求仍在使用的缓存。",
      optimization: "Rust 后端沿用按组件记录和释放锁的接口，单独释放 SWA 的锁，并通过两套后端的共享测试核对行为。兼容配置默认使用 Rust，会话感知缓存等配置回退到 Python。",
      effectsAndLimits: { resultSummary: "PR 报告两套共享缓存 GPU 测试各通过 1,289 项，并记录相同适用性跳过。", experimentalConditions: "PR 记录基于 head 85e244caa9 的 CPU 检查和 NVIDIA Base、Extra CI。", limitations: "这些测试主要验证功能与后端行为，驱逐延迟和端到端吞吐属于另外的性能问题。" },
      evidenceRefs: [
        { refId: "tree-pr", section: "PR 描述中 #41276、#41325 及后端验证", quoteExcerpt: "摘要：按组件保留锁记录，允许单独释放 SWA 组件的锁，同时保留其他组件的锁。", metrics: ["两套共享缓存 GPU 测试各通过 1,289 项"], sourceUrl: rustTreePr },
        { refId: "tree-current", section: "UnifiedRadixCache.evict_for_alloc", quoteExcerpt: "摘要：以目标分配量为输入，按池的回收规则释放可驱逐空间。", metrics: [], sourceUrl: source.sglangTree },
      ],
    }],
  },
  {
    id: "running", index: 2, slug: "running-request-pressure", shortTitle: "下一轮空间不够怎么办",
    title: "运行请求下一轮扩容失败时，如何继续推进？", priorityBadge: "调度与恢复",
    gap: {
      background: "当前已接纳一批生成请求。即使没有新请求进入，多个序列也可能同时需要新页；给定下一步需求和可回收空间，调度器要决定哪些请求继续、哪些等待或让出 KV。结果影响生成中断、重算开销以及长输出请求的尾延迟。",
      existingLimitations: "vLLM 的运行分支逐请求尝试分配，可抢占运行请求并重置其计算进度。SGLang 先评估 Decode 批次，仍不足时回撤并复查。BidKV 在已有容量缺口时按释放收益和预估扰动选择暂停对象，FastServe 与 ConServe 则研究如何调整抢占时机。共享块要等最后一个引用解除才可回收，异步执行也可能推迟槽位归还。",
      researchOpportunity: "固定模型、KV 预算和到达序列，逐档提高输出长度与并发。记录各调度步的分配失败、暂停或回撤、重新准入和重算 token，比较静态余量下的 P99 TTFT、P99 token 间隔与完成吞吐，识别准入等待和重算开销的转折点。",
    },
    papers: [{
      id: "paper-pagedattention", kind: "paper", paperId: "arxiv:2309.06180", arxivId: "2309.06180",
      title: "Efficient Memory Management for Large Language Model Serving with PagedAttention", url: pagedAttention,
      authors: ["Woosuk Kwon", "Zhuohan Li", "Siyuan Zhuang", "Ying Sheng", "Lianmin Zheng", "Cody Hao Yu", "Joseph E. Gonzalez", "Hao Zhang", "Ion Stoica"],
      venueOrYear: "2023", venueName: "SOSP", venueTier: "ccf_a", publicationStatus: "accepted", readDepth: "sections",
      summaryLine: "把 KV 按块按需分配，并比较生成阶段空间耗尽后的 CPU 换出和重算。",
      problem: { scenario: "输出长度事先未知，多个序列边生成边增长。", existingGap: "预留过多浪费空间，按需增长又可能让后续迭代缺块。", impact: "调度需要暂停部分序列，同时为之后恢复其进度付出代价。" },
      method: { keyIdea: "以块表映射逻辑 KV 与物理块，随需要扩容。", designPoints: [
        { title: "按需分配", challengeAddressed: "每个序列的 KV 随生成逐步增长。", mechanism: "只在需要新物理块时申请空间，并允许前缀共享。" },
        { title: "恢复路径", challengeAddressed: "序列暂停后需要重建可读的 KV。", mechanism: "历史实现比较 CPU 换出与把已生成 token 拼回输入后重算。" },
      ] },
      effectsAndLimits: { performanceSummary: "论文 §7.3 随块大小对比换出和重算，两者的相对成本随配置变化。", experimentalConditions: "论文原型的块大小与换出、重算对照，涉及 GPU 计算与 CPU–GPU 传输。", limitations: "换出与重算结果依赖带宽、块大小以及序列的共享方式。", engineeringApplicability: "当前 vLLM 的常规抢占语义由 _preempt_request 及重新准入代码确定。" },
      evidenceRefs: [
        { refId: "paged-schedule", section: "§4.5 调度与抢占", quoteExcerpt: "摘要：生成序列可能在请求物理块时耗尽容量，论文分别描述了换出和重算。", metrics: [], sourceUrl: `${pagedAttention}#S4.SS5` },
        { refId: "paged-ablation", section: "§7.3 换出与重算", quoteExcerpt: "摘要：对照块大小对换出与重算相对成本的影响。", metrics: ["块大小", "恢复策略开销"], sourceUrl: `${pagedAttention}#S7.SS3` },
      ],
    }, ...KV_PREEMPTION_PAPERS],
    prs: [{
      id: "pr-vllm-44594", kind: "pr", prId: "vllm-project/vllm#44594", repository: "vllm-project/vllm", number: 44594,
      title: "[Core] Add kvcache watermark to reduce preemptions", displayTitle: "用 KV 容量余量降低反复抢占", url: watermarkPr,
      state: "merged", mergedAt: "2026-06-11", vllmStatus: "merged_core", ascendApplicability: "unverified",
      ascendEvidence: "PR 基准来自单张 NVIDIA GB200。", hardwareDependency: "水位控制位于 vLLM 调度器。性能数字对应 GB200 实验。",
      summaryLine: "在已有运行请求时，为等待或被抢占请求的准入设置可配置的 KV 余量，给在途生成留出扩容空间。",
      problem: "长输出、高并发时，短 prompt 容易先通过准入，后续 decode 一起增长可能造成重复抢占和重算。",
      optimization: "用 watermark 把一部分 KV 容量作为准入余量，约束等待和被抢占请求。现行默认值为 0，运行分支仍独立检查本步分配容量。",
      effectsAndLimits: { resultSummary: "PR 的 5% 水位对照中，抢占从 1,065 次降到 187 次，P99 ITL 从 40.62 ms 降到 17.70 ms，P99 TTFT 从 25.51 s 升到 28.94 s。", experimentalConditions: "Qwen2.5-7B-Instruct、单张 GB200、TP1、16 GiB KV、关闭前缀缓存、开启 chunked prefill，合成输入约 1,000 token、输出约 5,000 token，并发上限 128。", limitations: "参数对吞吐和延迟的影响依赖负载和预算，启用前缀缓存时需要重新测量。" },
      evidenceRefs: [
        { refId: "watermark-bench", section: "PR 基准配置和结果表", quoteExcerpt: "摘要：相同配置下扫描五档 watermark，同时报告抢占、吞吐和延迟。", metrics: ["抢占次数", "P99 ITL", "P99 TTFT"], sourceUrl: watermarkPr },
        { refId: "watermark-current", section: "KVCacheManager.allocate_slots", quoteExcerpt: "摘要：已有运行请求时，等待或被抢占请求的准入计算加入水位余量。", metrics: [], sourceUrl: source.vllmBudget },
      ],
    }],
  },
  {
    id: "recovery", index: 3, slug: "kv-recovery", shortTitle: "恢复时载入还是重算",
    title: "GPU 槽位归还后，恢复请求需要付出多少代价？", priorityBadge: "KV 恢复",
    gap: {
      background: "运行请求暂停或对话结束一轮后，调度器可以保留部分 KV、把它移到主机或 SSD，或在恢复时重算。已知剩余空间、预计复用间隔和各层带宽时，需要决定保留多少、从哪一层取回，以及让恢复请求何时进入批次。",
      existingLimitations: "InferCept 研究等待工具期间在 GPU 保留、换出和重算之间如何选。Bidaw 研究把哪些历史 KV 留在主机内存，以及怎样减轻 SSD 读回造成的阻塞。Strata 用 GPU 汇聚传输并按加载成本组织批次，缓解长前缀读回与重复计算。三者的暂停场景、硬件和延迟指标各有条件。",
      researchOpportunity: "固定前缀长度、模型与并发，只改变恢复间隔和主机带宽。对照 GPU 保留、主机卸载和重算，分别记录复用 token、恢复耗时、对同批 Decode 流的尾延迟影响，以及每节省一次重算所占用的缓存空间。",
    },
    papers: KV_RECOVERY_PAPERS,
    prs: [],
  },
];
