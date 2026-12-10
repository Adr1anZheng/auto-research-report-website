import type { AclGraphPaperCard } from "./aclgraph-analysis";

const wild = "https://www.usenix.org/conference/atc25/presentation/wang-jiahao";
const wildText = "https://arxiv.org/html/2506.02634v3";
const lpc = "https://proceedings.neurips.cc/paper_files/paper/2025/hash/414f642a1ea9350006669774cba9bcd4-Abstract-Conference.html";
const lpcText = "https://papers.nips.cc/paper_files/paper/2025/file/414f642a1ea9350006669774cba9bcd4-Paper-Conference.pdf";
const bidKv = "https://sc26.supercomputing.org/proceedings/papers/paper_pages/pap1108.html";
const bidKvCode = "https://github.com/CGCL-codes/BidKV";
const bidKvBenchmark = "https://github.com/vLLM-HUST/vllm-ascend-hust-bidkv#key-results-from-sc26-paper";
const fastServe = "https://www.usenix.org/conference/nsdi26/presentation/wu-bingyang";
const fastServeText = "https://www.usenix.org/system/files/nsdi26-wu-bingyang.pdf";
const conServe = "https://proceedings.mlr.press/v306/qiao26i.html";
const conServeText = "https://arxiv.org/html/2410.01228v2";
const inferCept = "https://proceedings.mlr.press/v235/abhyankar24a.html";
const inferCeptText = "https://arxiv.org/html/2402.01869";
const bidaw = "https://www.usenix.org/conference/fast26/presentation/hu-shipeng";
const bidawText = "https://www.usenix.org/system/files/fast26-hu-shipeng.pdf";
const strata = "https://www.usenix.org/conference/osdi26/presentation/xie-zhiqiang";
const strataText = "https://www.usenix.org/system/files/osdi26-xie-zhiqiang.pdf";

export const KV_PREFIX_PAPERS: AclGraphPaperCard[] = [
  {
    id: "paper-kvcache-in-the-wild", kind: "paper", paperId: "arxiv:2506.02634", arxivId: "2506.02634",
    title: "KVCache Cache in the Wild: Characterizing and Optimizing KVCache Cache at a Large Cloud Provider", url: wild,
    authors: ["Jiahao Wang", "Jinbo Han", "Xingda Wei", "Sijie Shen", "Dingyan Zhang", "Chenguang Fang", "Rong Chen", "Wenyuan Yu", "Haibo Chen"],
    venueOrYear: "2025", venueName: "USENIX ATC", venueTier: "top_venue", publicationStatus: "accepted", readDepth: "sections",
    summaryLine: "用云服务轨迹刻画不同请求的复用规律，按请求类别和前缀位置决定优先驱逐哪些缓存块。",
    problem: { scenario: "同一缓存服务承载文本、多模态、文件分析和搜索等请求。", existingGap: "单靠最近一次访问时间，难以反映各类请求的复用间隔、有效期和前缀位置差异。", impact: "有限容量被较难再次命中的块占用时，实际可省下的 Prefill 计算会降低。" },
    method: { keyIdea: "从生产轨迹拟合按请求类别区分的重用概率，并把概率转换成淘汰优先级。", designPoints: [
      { title: "按工作负载估计重用", challengeAddressed: "各类请求的复用时间分布不同。", mechanism: "利用每类负载的时间分布和缓存有效期估计块在近期再次被命中的概率。" },
      { title: "用前缀位置打破平局", challengeAddressed: "丢掉前部块可能截断后续块的可复用前缀。", mechanism: "同等复用概率下优先保留靠前的块。实现按负载维护队列，以减少每次驱逐的搜索范围。" },
    ] },
    effectsAndLimits: { performanceSummary: "论文在真实轨迹上报告，工作负载感知的策略在容量紧张时改善缓存命中，并缩短首 token 等待。", experimentalConditions: "§4.3 用匿名云服务轨迹评估策略。端到端回放用构造的输入复现原轨迹的前缀命中关系和输出长度。", limitations: "请求类别和复用分布来自该服务，迁移到新负载时需要重新校准。", engineeringApplicability: "适用于给已确认可回收的前缀块排序，可与准入策略和运行请求抢占分别评估。" },
    evidenceRefs: [
      { refId: "wild-priority", section: "§4.2 与表 2", quoteExcerpt: "作者按负载估计块的未来复用概率，并把块的位置和有效期纳入排序。", metrics: [], sourceUrl: `${wildText}#S4.SS2` },
      { refId: "wild-evaluation", section: "§4.3 轨迹与端到端评估", quoteExcerpt: "匿名轨迹的回放保留命中关系与生成长度，并比较不同缓存容量。", metrics: ["缓存命中率", "首 token 延迟"], sourceUrl: `${wildText}#S4.SS3` },
    ],
  },
  {
    id: "paper-learned-prefix-caching", kind: "paper", paperId: "doi:10.52202/085713-1526",
    title: "Learned Prefix Caching for Efficient LLM Inference", url: lpc,
    authors: ["Dongsheng Yang", "Austin Li", "Kai Li", "Wyatt Lloyd"],
    venueOrYear: "2025", venueName: "NeurIPS", venueTier: "top_venue", publicationStatus: "accepted", readDepth: "sections",
    summaryLine: "从会话内容预测是否会有下一轮，把续聊概率和最近访问时间用于前缀淘汰。",
    problem: { scenario: "大量会话各自生成一轮结果，只有部分会话继续追问。", existingGap: "LRU 用最近访问时间排序，相近时间结束的会话可能有不同的续聊概率。", impact: "保留已结束会话的历史会减少活跃会话可用的前缀容量。" },
    method: { keyIdea: "把会话是否继续的预测用于闲置前缀块的排序。", designPoints: [
      { title: "从历史估计续聊概率", challengeAddressed: "最近访问时间本身提供的线索有限。", mechanism: "对历史用户提示提取文本嵌入，使用 MLP 分类器预测续聊概率。" },
      { title: "概率随时间衰减", challengeAddressed: "迟迟未被使用的块需要让出容量。", mechanism: "缓存用最小堆维护随时间更新的优先级，容量压力出现时从低概率项开始回收。" },
    ] },
    effectsAndLimits: { performanceSummary: "图 4 报告，在达到与 LRU 相同命中率时，所需缓存容量可减少 18% 至 47%。", experimentalConditions: "vLLM 原型对照 LRU，回放 LMSys、ShareGPT、Chatbot-Arena。容量实验将前缀与运行 KV 的合计预算设为 6 万至 16 万 token。", limitations: "结果依赖会话内容、用户追问方式和预测开销。固定模板或文档前缀共享需要按实际负载评估。", engineeringApplicability: "与按负载类别估计复用的策略相比，LPC 提供逐会话信号，接入时需计入预测器的显存与计算成本。" },
    evidenceRefs: [
      { refId: "lpc-eviction", section: "§3.4 前缀缓存管理", quoteExcerpt: "作者用续聊概率和访问时间维护最小堆，取出优先级最低的可回收块。", metrics: [], sourceUrl: `${lpcText}#page=5` },
      { refId: "lpc-capacity", section: "§4.3 与图 4", quoteExcerpt: "三组对话数据在多档容量下与 LRU 做命中率对照。", metrics: ["相同命中率下所需容量减少 18% 至 47%"], sourceUrl: `${lpcText}#page=8` },
    ],
  },
];

export const KV_PREEMPTION_PAPERS: AclGraphPaperCard[] = [
  {
    id: "paper-bidkv", kind: "paper", paperId: "sc26:pap1108",
    title: "BidKV: Utility-Guided Preemption Scheduling for KV-Pressure LLM Serving", url: bidKv,
    authors: ["Yanbo Chen", "Mingqi Wang", "Shuhao Zhang", "Xiaofei Liao", "Hai Jin"],
    venueOrYear: "2026", venueName: "SC", venueTier: "ccf_a", publicationStatus: "accepted", readDepth: "abstract_only",
    summaryLine: "KV 不够时，按可释放容量和预估抢占代价给运行请求排序，由 vLLM 或 SGLang 执行原有抢占。",
    problem: { scenario: "在线推理遇到 GPU KV 容量缺口，需要从运行请求中选择一部分暂停。", existingGap: "按队列顺序或只按可释放容量挑选，可能中断已经投入较多计算、恢复时重算代价较高的请求。", impact: "回收虽然短期腾出空间，重算仍可能继续挤占新请求的 Prefill，推高首 token 尾延迟。" },
    method: { keyIdea: "用单位扰动可以释放的 KV 容量为候选请求排序。", designPoints: [
      { title: "估算每个请求的收益和代价", challengeAddressed: "可释放的槽位相同，暂停不同请求的后果可能不同。", mechanism: "用可释放 token 数表示收益，用解码进度与历史抢占次数等信号估计扰动，再以两者的比值计算效用。" },
      { title: "在原生抢占路径内选择对象", challengeAddressed: "不同引擎的 KV 管理和重排队接口不同。", mechanism: "通过适配器把效用排序接到 vLLM 或 SGLang，选定请求后交给各引擎原有机制回收并恢复。" },
    ] },
    effectsAndLimits: { performanceSummary: "会议摘要报告，vLLM 对照中 P95 TTFT 降低逾 90%，300 ms SLO 达成率提高 14.8 个百分点。SGLang 对照中 P95 TTFT 降低 94.6%，SLO 达成率提高 38.8 个百分点。", experimentalConditions: "两组实验使用 Llama-3.1-8B-Instruct 与 ShareGPT 轨迹。公开基准说明记录了 RTX A6000，vLLM 的 SLO 增量对应每秒 3.8 个请求。原生对照分别为论文使用的 vLLM 抢占策略和 SGLang LRU。", limitations: "扰动是在线估计值，收益依赖请求长度、到达速率和内存压力。作者的公开基准说明也记录了相对最高吞吐策略约 7% 的吞吐差距。", engineeringApplicability: "可作为运行请求抢占时的候选选择策略。与闲置前缀的缓存淘汰顺序可以分别比较。" },
    evidenceRefs: [
      { refId: "bidkv-sc26", section: "SC 2026 正式论文条目与摘要", quoteExcerpt: "会议摘要给出两套引擎的 P95 TTFT 与 SLO 达成率对照。", metrics: ["vLLM P95 TTFT 降低逾 90%", "SGLang P95 TTFT 降低 94.6%"], sourceUrl: bidKv },
      { refId: "bidkv-code", section: "作者公开实现 · 效用定义与框架适配", quoteExcerpt: "效用按可释放容量除以估计扰动计算，选定后由引擎执行回收。", metrics: [], sourceUrl: `${bidKvCode}#overview` },
      { refId: "bidkv-bench", section: "团队公开基准说明 · 负载与结果表", quoteExcerpt: "基准说明列出 vLLM 的 SLO 对照点、SGLang 对照和吞吐取舍。", metrics: ["vLLM 300 ms SLO 达成率提高 14.8 个百分点", "SGLang SLO 达成率提高 38.8 个百分点"], sourceUrl: bidKvBenchmark },
    ],
  },
  {
    id: "paper-fastserve", kind: "paper", paperId: "usenix:nsdi26-wu-bingyang", arxivId: "2305.05920",
    title: "FastServe: Iteration-Level Preemptive Scheduling for Large Language Model Inference", url: fastServe,
    authors: ["Bingyang Wu", "Yinmin Zhong", "Zili Zhang", "Shengyu Liu", "Fangyue Liu", "Yuanhang Sun", "Gang Huang", "Xuanzhe Liu", "Xin Jin"],
    venueOrYear: "2026", venueName: "NSDI", venueTier: "top_venue", publicationStatus: "accepted", readDepth: "sections",
    summaryLine: "在生成步之间按优先级切换请求，按预计再次执行的时机主动换出或预取 KV。",
    problem: { scenario: "长请求已经占据批次时，有短而紧急的请求到达。", existingGap: "让运行请求一直执行到完成会造成队首阻塞，临时启动整份 KV 换入又会增加等待。", impact: "短任务的响应时间和生成期间的延迟目标都容易受到长任务影响。" },
    method: { keyIdea: "把迭代级抢占和主动 KV 换入换出配合起来。", designPoints: [
      { title: "按输入长度跳过部分队列", challengeAddressed: "调度器能看到输入长度，输出长度尚未知。", mechanism: "用多级反馈队列确定初始优先级，后续在生成边界调整，允许让出执行机会。" },
      { title: "提前搬运待运行请求的 KV", challengeAddressed: "等到抢占发生后再加载 KV 会阻塞下一步。", mechanism: "估计各请求下次运行的时刻，优先恢复即将运行者，并把迁移和现有计算重叠。" },
    ] },
    effectsAndLimits: { performanceSummary: "在论文采用的同等延迟目标下，端到端最高报告相对 vLLM 的 6.1 倍吞吐。", experimentalConditions: "端到端使用 A100 40 GB 机器，覆盖 OPT 与 Llama3 模型，设计消融使用单张 A100。对照 vLLM 为 v0.6.1。", limitations: "总体收益包含队列与执行系统的改动。可重叠的换入时间由 PCIe 带宽、KV 体积和计算窗口决定。", engineeringApplicability: "这里参考单个引擎内的迭代抢占和恢复顺序，用于分析运行请求何时让出资源。" },
    evidenceRefs: [
      { refId: "fastserve-swap", section: "§4 主动换入换出与图 9", quoteExcerpt: "根据预计下次执行时刻决定哪个请求先移出 GPU、哪个先恢复。", metrics: [], sourceUrl: `${fastServeText}#page=8` },
      { refId: "fastserve-eval", section: "§6.1–6.2 基线与端到端性能", quoteExcerpt: "论文按相同延迟要求比较吞吐，并给出历史 vLLM 基线版本。", metrics: ["相同延迟目标下最高 6.1 倍吞吐"], sourceUrl: `${fastServeText}#page=11` },
    ],
  },
  {
    id: "paper-conserve", kind: "paper", paperId: "pmlr:v306/qiao26i", arxivId: "2410.01228",
    title: "ConServe: Fine-Grained GPU Harvesting for LLM Online and Offline Co-Serving", url: conServe,
    authors: ["Yifan Qiao", "Shan Yu", "Shu Anzai", "Haoran Ma", "Shuo Yang", "Yang Wang", "Miryung Kim", "Yongji Wu", "Yang Zhou", "Jiarong Xing", "Joseph E. Gonzalez", "Ion Stoica", "Harry Xu"],
    venueOrYear: "2026", venueName: "ICML", venueTier: "top_venue", publicationStatus: "accepted", readDepth: "sections",
    summaryLine: "在线请求到达时快速暂停低优先级离线计算，借助增量备份和预取缩短 KV 回收与恢复路径。",
    problem: { scenario: "同一服务混跑有严格延迟目标的在线请求与可等待的离线任务。", existingGap: "以完整迭代或请求为单位抢占时，在线请求要等计算停下。若停下后才复制全部 KV，回收显存也会拖延。", impact: "更粗的资源切换粒度会让在线排队增长，或者迫使系统放弃可用的离线吞吐。" },
    method: { keyIdea: "把中断计算和释放 KV 分开，让 KV 在正常生成期间增量备份。", designPoints: [
      { title: "按层暂停离线计算", challengeAddressed: "完整迭代可能过长，无法及时应对在线到达。", mechanism: "在一次迭代内部提供更细的停止边界，限制在线任务等待离线计算的时间。" },
      { title: "按 token 增量备份与预取", challengeAddressed: "一次性换出整个请求会在抢占时集中搬运。", mechanism: "后台只复制新增的 KV。抢占时按需回收已有备份的 GPU 槽位，恢复前提前读回。" },
    ] },
    effectsAndLimits: { performanceSummary: "表 2 的混合离线负载下，从 Sarathi-P 换为 ConServe 后，离线吞吐从 895 升至 1,553 token/s。在线 P99 首 token 延迟从 2.91 s 降至 1.14 s，P99 输出 token 间隔从 441 ms 降至 201 ms。", experimentalConditions: "Llama-3.1 70B 在配有 H100 的 DGX 主机上回放 10 分钟的 BurstGPT 在线请求，并混跑三种离线任务。Sarathi-P 是作者在 vLLM 0.8.4 上实现的 Sarathi 抢占配置，在线请求优先，离线任务使用剩余 token 预算。", limitations: "结果来自调度、中断与增量 KV 管理的组合，适用于有可中断离线工作的场景。", engineeringApplicability: "增量备份将部分回收成本提前到执行期间，实施时需要为主机容量和传输带宽计费。" },
    evidenceRefs: [
      { refId: "conserve-checkpoint", section: "§4.4 与图 5", quoteExcerpt: "分步备份新 token 的 KV，使回收时可先归还已备份的 GPU 槽位。", metrics: [], sourceUrl: `${conServeText}#S4.SS4` },
      { refId: "conserve-eval", section: "§6.3 表 2 · Mixed 行", quoteExcerpt: "在同一混合负载下，表 2 分别列出 Sarathi-P 和 ConServe 的离线吞吐与在线 P99 延迟。", metrics: ["离线吞吐 895 → 1,553 token/s", "在线 P99 首 token 延迟 2.91 → 1.14 s", "在线 P99 输出 token 间隔 441 → 201 ms"], sourceUrl: `${conServeText}#S6.SS3` },
    ],
  },
];

export const KV_RECOVERY_PAPERS: AclGraphPaperCard[] = [
  {
    id: "paper-infercept", kind: "paper", paperId: "pmlr:v235/abhyankar24a", arxivId: "2402.01869",
    title: "InferCept: Efficient Intercept Support for Augmented Large Language Model Inference", url: inferCept,
    authors: ["Reyna Abhyankar", "Zijian He", "Vikranth Srivatsa", "Hao Zhang", "Yiying Zhang"],
    venueOrYear: "2024", venueName: "ICML", venueTier: "top_venue", publicationStatus: "accepted", readDepth: "sections",
    summaryLine: "请求等待外部工具时，根据预期代价比较保留 KV、换出 KV 与恢复时重算。",
    problem: { scenario: "一次生成在外部工具或人工交互处暂停，回来后续接之前的上下文。", existingGap: "保留全部 KV 会长时间占用 GPU。丢弃后的重算和换出后的读回也会延迟恢复。", impact: "不同等待时长下，固定使用一种策略可能同时挤压批次容量和恢复速度。" },
    method: { keyIdea: "让调度器比较保留、换出、丢弃三种动作的预计资源浪费。", designPoints: [
      { title: "预估等待窗口", challengeAddressed: "工具返回时间不确定。", mechanism: "用预计暂停时间和 KV 占用估算保留成本，再与传输或重算成本比较。" },
      { title: "分块恢复", challengeAddressed: "长历史整段读回或重算会挤占后续小请求。", mechanism: "将换入与重算切分，穿插其他批次的工作来分摊恢复开销。" },
    ] },
    effectsAndLimits: { performanceSummary: "论文 §5 的 GPT-J 6B 混合负载在相同归一化延迟下，最高支持 vLLM 基线 1.6 倍的请求到达率。", experimentalConditions: "GPT-J 6B 运行在单张 A100。论文同时比较了保留、换出、改进丢弃等方案，并另外评估更大模型。", limitations: "策略收益取决于工具耗时估计和暂停比例，普通单轮对话的压力模式不同。", engineeringApplicability: "可用于比较恢复动作的成本。这里的暂停由外部调用触发，与因 KV 容量不足而回撤的触发条件不同。" },
    evidenceRefs: [
      { refId: "infercept-strategy", section: "§4 调度与分块恢复", quoteExcerpt: "依据预计资源浪费决定是否保留、换出或重新计算已生成历史。", metrics: [], sourceUrl: `${inferCeptText}#S4` },
      { refId: "infercept-eval", section: "§5 与图 2", quoteExcerpt: "相同归一化延迟下比较工具调用混合负载可承受的到达率。", metrics: ["GPT-J 6B 到达率最高为 vLLM 的 1.6 倍"], sourceUrl: `${inferCeptText}#S5` },
    ],
  },
  {
    id: "paper-bidaw", kind: "paper", paperId: "usenix:fast26-hu-shipeng",
    title: "Bidaw: Enhancing Key-Value Caching for Interactive LLM Serving via Bidirectional Computation–Storage Awareness", url: bidaw,
    authors: ["Shipeng Hu", "Guangyan Zhang", "Yuqi Zhou", "Yaya Wei", "Ziyan Zhong", "Jike Chen"],
    venueOrYear: "2026", venueName: "FAST", venueTier: "top_venue", publicationStatus: "accepted", readDepth: "sections",
    summaryLine: "用回复长度预测多轮会话的下次访问，把较难及时命中的主机 KV 下放到 SSD，并按读回成本排队。",
    problem: { scenario: "多轮交互的历史缓存跨主机 DRAM 和 SSD 保存，下一轮生成前要读回。", existingGap: "主机缓存仅按访问时间选淘汰对象，计算端也难以区分哪些等待请求会被慢盘拖住。", impact: "大量慢盘读回会推迟模型计算，并阻塞本可较快恢复的会话。" },
    method: { keyIdea: "让计算端把会话重用线索传给存储端，同时用存储层信息安排批次。", designPoints: [
      { title: "用回复估计重用距离", challengeAddressed: "用户阅读回复所需时间因回复长短而变化。", mechanism: "用近期生成回复的长度估计下次访问，在 DRAM 紧张时优先把低命中概率的缓存降到 SSD。" },
      { title: "按读回成本组织请求", challengeAddressed: "不同存储层和不同体积的 KV 恢复成本差异较大。", mechanism: "根据底层数据所在层和大小组织次序，让快层命中的请求更早执行。" },
    ] },
    effectsAndLimits: { performanceSummary: "在 ShareGPT 负载下，Bidaw 相对 FlashGen 的平均响应延迟最高降低 56.9%（图 17）。在论文自有的交互对话负载下，平均响应延迟相近时，FlashGen 每分钟可接纳 15.18 名新用户，Bidaw 可接纳 27.81 名，为 FlashGen 的 1.83 倍（图 15(c)）。", experimentalConditions: "两项对照均使用 OPT-13B。图 17 用泊松过程模拟 ShareGPT 用户的到达时间，图 15(c) 的吞吐数据来自 SSD 带宽为 1.5 GB/s 的实验。", limitations: "结果来自请求重排、存储淘汰和历史张量选择的组合。ShareGPT 缺少原始时间戳，论文报告按回复长度决策的淘汰策略在模拟的到达时间下未能降低未命中率。", engineeringApplicability: "这里的驱逐发生在主机层，候选 KV 可经 SSD 恢复，适合与 GPU 槽位回收的时序分别观察。" },
    evidenceRefs: [
      { refId: "bidaw-tiering", section: "§3.3 存储端淘汰策略", quoteExcerpt: "从模型回复估计带权重用距离，并据此比较不同缓存项在 DRAM 中的价值。", metrics: [], sourceUrl: `${bidawText}#page=8` },
      { refId: "bidaw-eval", section: "§5.1 图 15(c) 与 §5.3 图 17", quoteExcerpt: "交互对话负载对比相近延迟下的用户到达率，ShareGPT 负载对比平均响应延迟，两项对照均以 FlashGen 为基线。", metrics: ["ShareGPT 平均响应延迟最高降低 56.9%", "交互对话负载每分钟新用户数 15.18 → 27.81"], sourceUrl: `${bidawText}#page=12` },
    ],
  },
  {
    id: "paper-strata", kind: "paper", paperId: "usenix:osdi26-xie-zhiqiang",
    title: "Strata: Hierarchical Context Caching for Long Context Language Model Serving", url: strata,
    authors: ["Zhiqiang Xie", "Ziyi Xu", "Mark Zhao", "Yuwei An", "Vikram Sharma Mailthody", "Scott Mahlke", "Michael Garland", "Christos Kozyrakis"],
    venueOrYear: "2026", venueName: "OSDI", venueTier: "top_venue", publicationStatus: "accepted", readDepth: "sections",
    summaryLine: "将长前缀的大块 KV 传输与批次组织一起优化，减少分层命中后的加载等待与重复 Prefill。",
    problem: { scenario: "长前缀已经离开 GPU，随后多个请求在相近时刻命中或需要相同上下文。", existingGap: "零散的小传输利用不了带宽。调度器忽略加载成本时，批次可能整体等待，或在首个请求填充缓存前重复计算同一段历史。", impact: "即使前缀能从主机或 SSD 命中，读回和重复计算仍可能左右端到端延迟。" },
    method: { keyIdea: "同时改进分层 KV 的 I/O 布局和请求调度。", designPoints: [
      { title: "汇聚缓存传输", challengeAddressed: "GPU 分页 KV 的碎片布局影响连续加载。", mechanism: "解耦 GPU 和主机布局，通过 GPU 辅助整理，再发起更大的传输。" },
      { title: "让同前缀请求共享恢复结果", challengeAddressed: "第一个请求填充缓存前，后续请求可能重复 Prefill。", mechanism: "考虑同前缀依赖与加载时长进行调度，并将加载和可同时推进的计算配合。" },
    ] },
    effectsAndLimits: { performanceSummary: "论文的长上下文对照中，Llama-70B 在相同 TTFT 下，相对 vLLM-LMCache 的吞吐最高 5 倍，相对 TensorRT-LLM 最高 3.75 倍。", experimentalConditions: "§5 覆盖 H200、H20 存储节点和 GH200，评估 LooGLE、ReviewMT 等长上下文负载。最高值来自特定模型、负载和平台组合。", limitations: "收益包含 I/O 与调度优化。论文各层的默认替换策略仍是 LRU，读回时延由布局、链路和并发共同决定。", engineeringApplicability: "SGLang 实现可作为恢复路径的对照，评估时应单独记录缓存命中、读回耗时以及新增 Prefill token。" },
    evidenceRefs: [
      { refId: "strata-delay-hit", section: "§3.2 同前缀并发与重复计算", quoteExcerpt: "缓存未填充完成时，同前缀请求可能重复计算。长上下文放大这一代价。", metrics: [], sourceUrl: `${strataText}#page=5` },
      { refId: "strata-eval", section: "§5.1–5.2 与长上下文吞吐对照", quoteExcerpt: "在相同 TTFT 下比较三种分层缓存基线，结果按模型与负载报告。", metrics: ["相对 vLLM-LMCache 最高 5 倍吞吐", "相对 TensorRT-LLM 最高 3.75 倍吞吐"], sourceUrl: `${strataText}#page=10` },
    ],
  },
];
