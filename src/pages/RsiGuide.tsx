import { ArrowDown, ArrowRight, ArrowUpRight, Check, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import { rsiAnalysisPath, rsiResearchCutoff, rsinferRepository, rsinferSource } from "./rsi-analysis";
import "./rsi-guide.css";

const cycle = [
  ["剖析瓶颈", "用请求轨迹和设备时间线，看时间花在排队、数据搬运还是算子。"],
  ["实现候选", "Agent 或工程师修改算子、调度或执行路径，先在目标环境中试跑。"],
  ["独立验收", "用受保护的评测检查输出、实际服务负载和冷启复现。"],
  ["继承结果", "通过的实现进入下一轮，失败的实验也留下条件和原因。"],
] as const;

const changeBench = [
  { engine: "RSInfer 热更新", seconds: 1.41 },
  { engine: "SGLang 0.5.23 重启", seconds: 67.40 },
  { engine: "vLLM 0.26.0 重启", seconds: 96.85 },
];

const kernelReading = [
  {
    problem: "kernel-search",
    label: "用反馈继续搜索",
    detail: "每轮保存可执行实现，记录编译、数值和设备计时，再选择该调参数、改访存还是换计算方法。",
    works: [["ForgeKernel", "forgekernel"], ["JustGoal", "justgoal"], ["KernelFoundry", "kernelfoundry"], ["CUDA Agent", "cuda-agent"], ["KernelSeek", "kernelseek"], ["Houmao", "houmao"]],
  },
  {
    problem: "kernel-evaluation",
    label: "验证真实工作与收益",
    detail: "复测未见过的形状和布局，确认实际执行的是候选内核，再对照设备能力和生产后端。",
    works: [["robust-kbench", "robust-kbench"], ["SOL-ExecBench", "sol-execbench"], ["Atrex-Bench / AKA", "atrex"], ["AutoTuneBench", "autotunebench"]],
  },
  {
    problem: "kernel-integration",
    label: "接回引擎做服务对照",
    detail: "给形状与精度设置分派条件，检查状态和执行图，并测不同并发下的请求性能。",
    works: [["KernelOPT", "kernelopt"], ["FlashInfer-Bench", "flashinfer-bench"], ["Kernel-Smith", "kernel-smith"], ["Gated DeltaNet", "gdn-blackwell"]],
  },
  {
    problem: "kernel-portability",
    label: "到目标设备复用经验",
    detail: "保留计算合同和失败记录，在新设备实测分块、搬运与并行策略。昇腾还要联调 host tiling 和设备核。",
    works: [["MetaInfer", "metainfer"], ["KernelEvolve", "kernelevolve"], ["GEAK", "geak"], ["AscendOptimizer", "ascendoptimizer"], ["EvoKernel", "evokernel"]],
  },
] as const;

export default function RsiGuide() {
  return <article className="rsi-guide" aria-label="推理引擎自进化导引">
    <section className="rsi-guide-section" aria-labelledby="rsi-cycle-heading">
      <h2 id="rsi-cycle-heading">一次加速怎样进入下一轮</h2>
      <p>推理引擎负责载入模型、合批调度、管理缓存和执行逐 token 生成。这里的 RSI（Recursive Self-Improvement，递归自优化）指持续改进这套引擎的实现。Agent 或工程师利用上一轮的代码、测量和失败记录寻找下一处瓶颈。</p>
      <figure className="rsi-figure">
        <ol className="rsi-cycle">
          {cycle.map(([name, detail], index) => <li key={name}>
            {index > 0 && <ArrowRight className="rsi-cycle-arrow" size={18} aria-hidden="true" />}
            <strong>{name}</strong>
            <span>{detail}</span>
          </li>)}
        </ol>
        <div className="rsi-loop-return"><RotateCcw size={16} aria-hidden="true" /> 带着新基线和试验记录，重新定位当前瓶颈</div>
        <figcaption>例如，更快的 Decode 算子可能让 CPU 调度成为耗时最大的环节。下一轮需要重新测量请求的关键路径。</figcaption>
      </figure>
    </section>

    <section className="rsi-guide-section" aria-labelledby="rsi-engine-research-heading">
      <h2 id="rsi-engine-research-heading">怎样让 Agent 改动整条推理路径</h2>
      <p>同一次优化可能涉及算子、缓存、调度和通信。研究者有的让 Agent 改一个已经可运行的目标引擎，有的让它设计专用引擎，也有工作把模型相关改动封装在通用框架内。</p>
      <div className="rsi-notes rsi-kernel-reading">
        <div>
          <h3><Link to={rsiAnalysisPath("inheritance", "enginetailor")}>EngineTailor <ArrowUpRight size={15} aria-hidden="true" /></Link></h3>
          <p>每个模型、设备和负载有一个带完整执行与验证路径的最小引擎。已验收的方案可迁移到新目标。论文中，Qwen3-4B/SM100 在并发 16 重新验收一个图边界实现，吞吐从 3,078.6 到 4,654.8 tok/s。</p>
        </div>
        <div>
          <h3><Link to={rsiAnalysisPath("engine-architecture")}>生成专用引擎与发展通用框架 <ArrowUpRight size={15} aria-hidden="true" /></Link></h3>
          <p>VibeServe 迭代系统设计与实现。WeaveLayer 保留通用运行器与人工架构决策。RoofLang 用分析模型先估算新架构的效果。</p>
          <ul aria-label="引擎架构代表工作">
            <li><Link to={rsiAnalysisPath("engine-architecture", "vibeserve")}>VibeServe</Link></li>
            <li><Link to={rsiAnalysisPath("engine-architecture", "weavelayer")}>WeaveLayer</Link></li>
            <li><Link to={rsiAnalysisPath("engine-architecture", "rooflang")}>RoofLang</Link></li>
          </ul>
        </div>
        <div>
          <h3><Link to={rsiAnalysisPath("optimization-budget")}>缩短达到目标的时间 <ArrowUpRight size={15} aria-hidden="true" /></Link></h3>
          <p>A2Optimizer 在 CPU 仿真中筛选候选，再由真机确认。Arbor 比较如何分配搜索预算，Simthesizer 用真实运行核对新仿真组件。</p>
          <ul aria-label="搜索与试验成本代表工作">
            <li><Link to={rsiAnalysisPath("optimization-budget", "a2optimizer")}>A2Optimizer</Link></li>
            <li><Link to={rsiAnalysisPath("optimization-budget", "arbor")}>Arbor</Link></li>
            <li><Link to={rsiAnalysisPath("optimization-budget", "simthesizer")}>Simthesizer</Link></li>
          </ul>
        </div>
        <div>
          <h3><Link to={rsiAnalysisPath("acceptance")}>独立验证真实服务 <ArrowUpRight size={15} aria-hidden="true" /></Link></h3>
          <p>SWE-Serve 对同一批补丁加上真实服务测试，观察验收通过率。Humanity’s Last System 按留出流量测试从零构建的引擎，并在新容器里核对输出与服务性能。</p>
          <ul aria-label="整引擎验收代表工作">
            <li><Link to={rsiAnalysisPath("acceptance", "swe-serve")}>SWE-Serve</Link></li>
            <li><a href="https://syfi.cs.washington.edu/blog/2026-11-20-introducing-hls/" target="_blank" rel="noreferrer">Humanity’s Last System ↗</a></li>
          </ul>
        </div>
      </div>
    </section>

    <section className="rsi-guide-section" aria-labelledby="rsi-kernels-heading">
      <h2 id="rsi-kernels-heading">算子怎样从第一版迭代到可部署</h2>
      <p>以解码注意力为例，先用服务轨迹确定常见的批大小、上下文长度、KV 布局和精度。Agent 可以从参考实现开始改写。每轮编译后核对输出，再用真实设备剖析区分启动开销、显存访问和计算瓶颈。通过的方案及其适用形状逐轮积累，最终在引擎里按请求重测。</p>
      <div className="rsi-notes rsi-kernel-reading">
        {kernelReading.map(({ problem, label, detail, works }) => <div key={problem}>
          <h3><Link to={rsiAnalysisPath(problem)}>{label} <ArrowUpRight size={15} aria-hidden="true" /></Link></h3>
          <p>{detail}</p>
          <ul aria-label={`${label}的代表工作`}>
            {works.map(([name, card]) => <li key={card}><Link to={rsiAnalysisPath(problem, card)}>{name}</Link></li>)}
          </ul>
        </div>)}
      </div>
      <figure className="rsi-figure">
        <div className="rsi-unit-pair rsi-kernel-results">
          <div><strong>4.78×</strong><span>SGLang 解码元数据算子在指定形状的加速</span></div>
          <div><strong>−0.35% 至 +1.75%</strong><span>同一合入改动在 24 个服务测点的延迟改善幅度</span></div>
        </div>
        <figcaption>两个数字来自 Kernel-Smith 的 H200 对照，覆盖元数据微基准和 Llama-3.1-8B-Instruct 服务。统计时保留了回退测点。 <Link to={rsiAnalysisPath("kernel-integration", "sglang-20778")}>查看合入 PR 与实验条件 <ArrowUpRight size={14} aria-hidden="true" /></Link></figcaption>
      </figure>
      <p>RSInfer 把这条路径接到了在线引擎。它用 AKA 异步搜索单算子，并在 <code>optimized-deepinfer</code> 分支接入为 SM100 发现的 Prefill 实现。<a href={`${rsinferSource}/.claude/skills/optimize-kernels-with-aka/SKILL.md`} target="_blank" rel="noreferrer">RSInfer 的 AKA 集成说明 ↗</a> · <a href="https://github.com/open-agent-infra/RSInfer/blob/87567b2e2960b3017bbcb5f5cbed9b9778a318ee/tests/gpu/ds1017_bench/README_zh.md" target="_blank" rel="noreferrer">Prefill 评测口径 ↗</a></p>
    </section>

    <section className="rsi-guide-section" aria-labelledby="rsi-rsinfer-heading">
      <h2 id="rsi-rsinfer-heading">RSInfer 如何在引擎运行时换代码</h2>
      <p>RSInfer 将调度、模型层和算子封装在可重载的逻辑单元里，权重、KV 池及 NCCL 通信组由更长寿命的状态单元持有。微内核依据接口和依赖生成变更计划，从而在支持的变更中复用已有进程与设备状态。 <a href={rsinferRepository} target="_blank" rel="noreferrer">RSInfer 项目 ↗</a> · <Link to={rsiAnalysisPath("live-state", "rsinfer-paper")}>RSInfer 技术报告解读 <ArrowUpRight size={14} aria-hidden="true" /></Link></p>
      <figure className="rsi-figure">
        <div className="rsi-architecture">
          <div className="rsi-core">
            <strong>微内核</strong>
            <span>生成动作计划，协调更新、提交和撤回</span>
          </div>
          <ArrowDown size={20} aria-hidden="true" />
          <div className="rsi-unit-pair">
            <div><strong>逻辑单元</strong><span>调度策略、模型层、算子和执行器</span></div>
            <div><strong>状态单元</strong><span>模型权重、KV 页、缓存索引、通信组</span></div>
          </div>
        </div>
        <figcaption>逻辑单元通过声明的接口访问状态。换算子前要检查旧 CUDA Graph 是否仍能安全调用，换状态布局时则要考虑排空、迁移或重建。 <a href={`${rsinferSource}/doc/modules.html`} target="_blank" rel="noreferrer">项目单元图 ↗</a> · <a href={`${rsinferSource}/doc/specs/state-changes.md`} target="_blank" rel="noreferrer">状态变更规格 ↗</a></figcaption>
      </figure>

      <div className="rsi-notes">
        <div><h3>准备与提交</h3><p>原生扩展可以在准备阶段异步编译。涉及多个 worker 时，先在安全点收尾在途工作，再执行变更、持久化提交决定，收齐提交确认后恢复流量。<a href={`${rsinferSource}/doc/specs/change.md#42-各阶段`} target="_blank" rel="noreferrer">变更协议 ↗</a></p></div>
        <div><h3>状态怎样失配</h3><p>RSInfer 曾遇到 MoE 专家重排后热重载模型，专家映射恢复到初始顺序，权重仍处于重排后的顺序。修复将位置记录与权重一起持有，再从实际位置重建映射。<a href={`${rsinferSource}/doc/framework-bugs/2026-11-16-eplb-model-reload-resets-maps-without-restoring-weights.md`} target="_blank" rel="noreferrer">问题与修复记录 ↗</a></p></div>
      </div>
    </section>

    <section className="rsi-guide-section" aria-labelledby="rsi-switch-heading">
      <h2 id="rsi-switch-heading">分清更新开销与服务性能</h2>
      <p>热更新先节省每次实验的等待。在 RSInfer 项目的单卡对照中，从发起 FCFS 策略代码更新到新版本可服务，热改约 1.4 秒，两个重启基线超过一分钟。</p>
      <figure className="rsi-figure rsi-benchmark">
        <div className="rsi-benchmark-label">FCFS 策略更新到可服务的耗时</div>
        <ul>
          {changeBench.map(({ engine, seconds }) => <li key={engine}>
            <span>{engine}</span>
            <div className="rsi-benchmark-track" aria-hidden="true">
              <div style={{ width: `${seconds}%` }} />
            </div>
            <strong>{seconds.toFixed(2)} s</strong>
          </li>)}
        </ul>
        <figcaption>项目实测，1×SM100，Qwen3.8-27B BF16，TP1，空闲引擎，权重文件已在页缓存。FCFS 对应 A1，每组 5 次取中位数。相同报告中，从磁盘换权重三组约 24.8–26.6 秒。 <a href={`${rsinferSource}/doc/evaluations/reload-time-vs-vllm-sglang.md`} target="_blank" rel="noreferrer">原始测试口径与干扰记录 ↗</a></figcaption>
      </figure>
      <p>RSInfer 技术报告的 4×SM100 DeepSeek-V4.1-Flash 试验在约 4.2 小时内记录 95 次变更，初次启动后没有重启。需要重录 16 个 CUDA Graph 桶的更新中位耗时 5.18 秒。在 256K AgentX 留出轨迹上，相对启用前缀缓存的 DeepInfer，输出吞吐提高 19.0–31.8%。 <Link to={rsiAnalysisPath("live-state", "rsinfer-paper")}>查看报告及试验条件 <ArrowUpRight size={14} aria-hidden="true" /></Link></p>
    </section>

    <section className="rsi-guide-section" aria-labelledby="rsi-seis-heading">
      <h2 id="rsi-seis-heading">SEIS 如何让优化跨轮积累</h2>
      <p>SEIS 从可运行的 mini-sglang 出发，在每条实验链内固定 Agent，跨会话继承代码和报告。多条链可以定期交流，再把合适的方案接到自己的实现上。最终引擎组合了 INT8 计算、融合算子、运行时改动与基于 prompt lookup 的推测解码。<Link to={rsiAnalysisPath("inheritance", "seis")}>SEIS 论文解读 <ArrowUpRight size={14} aria-hidden="true" /></Link></p>
      <div className="rsi-notes">
        <div><h3>3.27× 单请求吞吐</h3><p>Qwen3-0.6B 在单张 H100 上处理 100 条自然长度请求，最佳引擎从原版的 594 提升到 1,942 tok/s，三次重复取中位数。关闭推测解码后为 3.08×。</p></div>
        <div><h3>生成质量与路径审计</h3><p>GSM8K 为 379/660 → 386/660，长输入检索为 238/270 → 237/270。论文记录了评测未覆盖正常结束及完整词表时出现的问题。<a href="https://arxiv.org/pdf/2610.04646v1" target="_blank" rel="noreferrer">论文图 1、图 3 与 §6 ↗</a></p></div>
      </div>
    </section>

    <section className="rsi-guide-section" aria-labelledby="rsi-accept-heading">
      <h2 id="rsi-accept-heading">候选版本达到什么条件，才值得继承</h2>
      <p>热实例适合快试。RSInfer 项目建议通过全新启动的实例复核再晋级，让记录可追溯到具体代码、配置和环境。服务验收可以同时核对输出、资源状态和长短请求的表现。</p>
      <figure className="rsi-figure">
        <div className="rsi-request-timeline" aria-label="客户端看到的流式请求时间轴">
          <div><strong>请求发出</strong><span>开始计时</span></div>
          <span>TTFT <ArrowRight size={16} aria-hidden="true" /></span>
          <div><strong>收到首 token</strong><span>排队和 Prefill 都会影响等待</span></div>
          <span>生成后续 token <ArrowRight size={16} aria-hidden="true" /></span>
          <div><strong>收到末 token</strong><span>用剩余 token 数计算 TPOT</span></div>
        </div>
        <figcaption>TTFT 是从发出请求到收到首 token 的时间。输出至少两个 token 时，TPOT 是从首 token 到末 token 的时间除以首 token 之后的输出 token 数。固定压测窗口的 Goodput 可按每秒成功完成且同时满足延迟目标的请求数统计。</figcaption>
      </figure>
      <ul className="rsi-checks">
        <li><Check size={17} aria-hidden="true" /><span><strong>输出与状态</strong>。核验正常结束、目标用例的数值或状态一致性，以及与基线相同问题上的语义正确数。</span></li>
        <li><Check size={17} aria-hidden="true" /><span><strong>服务指标</strong>。在同一负载比较 Goodput，并按长短请求统计 TTFT P95、TPOT P95 和达标率。</span></li>
        <li><Check size={17} aria-hidden="true" /><span><strong>复现条件</strong>。保留版本、模型、设备、精度、并发、缓存状态和计时口径，换环境重新验证。</span></li>
      </ul>
      <p><a href={`${rsinferSource}/README.md#starting-your-own-rsi-branch`} target="_blank" rel="noreferrer">RSInfer 晋级流程 ↗</a> · <Link to={rsiAnalysisPath("acceptance", "distserve")}>DistServe 的服务指标 <ArrowUpRight size={14} aria-hidden="true" /></Link></p>
    </section>
    <section className="rsi-guide-section" aria-labelledby="rsi-coverage-heading">
      <h2 id="rsi-coverage-heading">检索范围</h2>
      <p>截至 <time dateTime={rsiResearchCutoff}>{rsiResearchCutoff}</time>，按推理系统自进化、Agent 算子生成与演化、端到端验收、异构迁移和真机试验成本检索 arXiv，再沿论文引用核对会议记录、作者项目与合入记录。证据卡注明来源版本，按试验给出基线、设备和测量条件。</p>
    </section>
    <Link className="rsi-next" to={rsiAnalysisPath()}>进入专题剖析 <ArrowRight size={18} aria-hidden="true" /></Link>
  </article>;
}
