import { useState } from "react";
import { ArrowRight, BookOpen, CircleCheck, Cpu, GitBranch, Network, Timer } from "lucide-react";
import { Link } from "react-router-dom";
import PipelineStageExperiment from "./PipelineStageExperiment";
import { PipelineGlossary, PipelineEvaluationNotes } from "./PipelineReorderingReading";
import {
  PIPELINE_PATH, buildPipelineSchedule, getPipelineCategoryProblems, pipelineCategoryHref, pipelineCardHref, pipelineScenarios,
  type PipelineCategory, type PipelineScenario, type PipelineTask,
} from "./pipeline-reordering";

function Timeline({ overlap, compute, communication, penalty, scale }: { overlap: boolean; compute: number; communication: number; penalty: number; scale: number }) {
  const schedule = buildPipelineSchedule(compute, communication, overlap, penalty);
  return <figure className="pipeline-timeline">
    <figcaption><div><span>{overlap ? "允许独立微批交叠" : "按微批串行推进"}</span><h4>{overlap ? "重排后" : "重排前"}</h4></div><strong>{schedule.total}<small> 时间单位</small></strong></figcaption>
    <div className="pipeline-chart-scroll" role="region" tabIndex={0} aria-label={overlap ? "重排后计算与通信时间线，可横向滚动" : "重排前计算与通信时间线，可横向滚动"}>
      <div className="pipeline-chart">
        <div className="pipeline-chart-axis"><span>同一刻度</span><div>{Array.from({ length: 5 }, (_, i) => <span key={i} style={{ left: (i * 25) + "%" }}>{Number((scale * i / 4).toFixed(1))}</span>)}</div></div>
        {(["compute", "communication"] as const).map(lane => <div className="pipeline-chart-row" key={lane}>
          <span className="pipeline-lane-label">{lane === "compute" ? <Cpu size={15} aria-hidden="true" /> : <Network size={15} aria-hidden="true" />}{lane === "compute" ? "计算" : "通信"}</span>
          <div className="pipeline-track">
            {!overlap && lane === "compute" && <span className="pipeline-wait" style={{ left: (compute / scale * 100) + "%", width: (communication / scale * 100) + "%" }}>等待</span>}
            {schedule.tasks.filter(t => t.lane === lane).map((task: PipelineTask) => <span
              key={task.id}
              className={"pipeline-task pipeline-task-" + lane + " pipeline-batch-" + task.batch.toLowerCase()}
              style={{ left: (task.start / scale * 100) + "%", width: ((task.end - task.start) / scale * 100) + "%" }}
              title={"微批 " + task.batch + " · " + (lane === "compute" ? "计算" : "通信") + "：" + task.start + "–" + task.end}
            >{task.batch}<small>{task.end - task.start}</small></span>)}
          </div>
        </div>)}
      </div>
    </div>
    <p className="pipeline-chart-caption">{overlap ? "A 的通信启动后，B 可以开始独立计算；两次通信仍按序执行。" : "A 的计算与通信全部完成后，B 才开始，计算资源在中间等待。"}</p>
  </figure>;
}

export function PipelineOverlapExperiment() {
  const [scenario, setScenario] = useState<PipelineScenario>("balanced");
  const [communication, setCommunication] = useState<number>(pipelineScenarios.balanced.communication);
  const config = pipelineScenarios[scenario];
  const serial = buildPipelineSchedule(config.compute, communication, false);
  const overlap = buildPipelineSchedule(config.compute, communication, true, config.penalty);
  const saved = serial.total - overlap.total;
  const scale = Math.max(serial.total, overlap.total);
  function selectScenario(next: PipelineScenario) {
    setScenario(next);
    setCommunication(pipelineScenarios[next].communication);
  }
  return <section className="pipeline-experiment" aria-labelledby="pipeline-experiment-title">
    <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">交互示意 · 两个独立微批，同一组工作</p><h3 id="pipeline-experiment-title">换一个执行时机，能省掉多少等待？</h3></div><Timer size={25} aria-hidden="true" /></header>
    <p className="pipeline-experiment-intro">把一批输入分成 A、B 两个微批。每个微批都先计算、再通信；B 的计算不需要 A 的通信结果，因此可以提前开始。</p>
    <div className="pipeline-scenario-tabs" role="group" aria-label="选择流水线场景">
      {(Object.keys(pipelineScenarios) as PipelineScenario[]).map(key => <button key={key} type="button" aria-pressed={scenario === key} onClick={() => selectScenario(key)}>{pipelineScenarios[key].label}</button>)}
    </div>
    <div className="pipeline-experiment-control"><label htmlFor="pipeline-communication">每个微批的通信耗时</label><input id="pipeline-communication" type="range" min={1} max={8} step={1} value={communication} onChange={e => setCommunication(Number(e.target.value))} /><output htmlFor="pipeline-communication">{communication} 时间单位</output></div>
    <div className="pipeline-timeline-grid">
      <Timeline overlap={false} compute={config.compute} communication={communication} penalty={0} scale={scale} />
      <Timeline overlap compute={config.compute} communication={communication} penalty={config.penalty} scale={scale} />
    </div>
    <div className={"pipeline-result" + (saved < 0 ? " pipeline-result-regression" : "")} aria-live="polite" aria-atomic="true">
      <strong>{saved > 0 ? "示意节省 " + saved + " 个时间单位" : saved < 0 ? "示意回退 " + (-saved) + " 个时间单位" : "本次重叠没有净收益"}</strong>
      <p>{scenario === "contention"
        ? "为表示资源争用，示意将 B 的计算从 " + config.compute + " 增至 " + (config.compute + config.penalty) + " 个时间单位。提前开始带来的收益，可能被并发降速抵消。"
        : scenario === "communication"
          ? "通信流仍按序处理 A 和 B。部分计算可以被覆盖，剩余通信仍在关键路径上，继续拆批未必更快。"
          : "单个任务的耗时没有变化，减少的是 A 通信期间的计算空闲；两条微批各自的计算到通信依赖仍然保留。"}</p>
    </div>
    <p className="pipeline-model-note">教学模型，时间为任意单位，不是硬件测量。假设单条计算流、单条通信流、两个独立微批；未计入拆批、图切换、额外访存和同步开销。实际收益需用同配置端到端实验核验。</p>
  </section>;
}

function PipelineDependencyFigure() {
  return <section className="pipeline-experiment" aria-labelledby="pipeline-dependency-title">
    <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">先看依赖，再看重叠</p><h3 id="pipeline-dependency-title">同一微批按序执行，不同微批可以独立推进</h3></div></header>
    <p>微批是从一批输入中拆出的小批。这里假设 A、B 的输入和所需缓存都已就绪，各自的计算结果只供自己的通信使用。</p>
    <figure className="pipeline-dependency-figure" aria-label="两个独立微批的数据依赖示意">
      {["A", "B"].map(batch => <div className="pipeline-dependency-row" key={batch}>
        <strong>微批 {batch}</strong><span>输入 {batch}</span><ArrowRight size={18} aria-hidden="true" /><span>计算 {batch}</span><ArrowRight size={18} aria-hidden="true" /><span>通信 {batch}</span>
      </div>)}
      <figcaption>每行内部保留计算到通信的依赖；两行之间没有数据依赖时，B 的计算可安排在 A 的通信期间。下面的时间线用同一组工作对比前后安排。</figcaption>
    </figure>
  </section>;
}

function PipelineBufferFigure() {
  return <section className="pipeline-experiment" aria-labelledby="pipeline-buffer-title">
    <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">一个已有修复的工程问题</p><h3 id="pipeline-buffer-title">提前准备下一步时，本步输入还要保存多久？</h3></div></header>
    <p>主机发起非阻塞上传后，设备可能稍后才读取源缓冲。第 N+1 步可以提前构建，同时要让第 N 步的数据一直保留到拷贝完成。</p>
    <figure className="pipeline-buffer-figure" aria-label="异步索引上传中共享源缓冲和逐步独立暂存的对比">
      <div className="pipeline-buffer-case">
        <h4>复用同一源缓冲</h4>
        <div className="pipeline-buffer-cells"><span>主机写入第 N 步索引</span><span className="pipeline-buffer-warning">读取前被 N+1 步覆盖</span></div>
        <p>设备稍后读取：拿到下一步的值，可能产生错误索引或挂起。</p>
      </div>
      <div className="pipeline-buffer-case">
        <h4>每步独立暂存</h4>
        <div className="pipeline-buffer-cells"><span>缓冲 N 保留本步索引</span><span>缓冲 N+1 准备下一步</span></div>
        <p>设备读取缓冲 N：本步值不变，拷贝完成后再复用。</p>
      </div>
      <figcaption>vLLM #66052 对 ShardQ 索引采用了逐步暂存修复；验证条件和限制保留在详情中。<Link to={pipelineCardHref("host-buffer", "pr-vllm-66052")}>查看已合入的修复案例</Link></figcaption>
    </figure>
  </section>;
}

function PipelineHostDeviceFigure() {
  return <section className="pipeline-experiment" aria-labelledby="pipeline-host-device-title">
    <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">跨轮衔接示意</p><h3 id="pipeline-host-device-title">本步在设备执行，主机准备下一步</h3></div><Cpu size={25} aria-hidden="true" /></header>
    <figure className="pipeline-host-figure" aria-label="主机准备与设备执行跨轮交叠示意">
      <div className="pipeline-process-row"><strong>主机</strong><span>准备第 N 步输入</span><span>准备第 N+1 步可提前完成的输入</span></div>
      <div className="pipeline-process-row"><strong>设备</strong><span className="pipeline-process-wait">等待输入</span><span>执行第 N 步</span></div>
      <figcaption>后半段表示主机准备与设备执行可以交叠。设备执行完第 N 步后，仍要等待第 N+1 步的全部必要输入就绪。方块宽度不代表实测时间。</figcaption>
    </figure>
  </section>;
}

function PipelineOperatorFigure() {
  return <section className="pipeline-experiment" aria-labelledby="pipeline-operator-title">
    <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">设备内依赖与资源示意</p><h3 id="pipeline-operator-title">先确认独立，再核对是否争用同一资源</h3></div><GitBranch size={25} aria-hidden="true" /></header>
    <figure className="pipeline-operator-figure" aria-label="算子数据依赖与共享设备资源示意">
      <div className="pipeline-operator-chains">
        <div><span>算子 A</span><ArrowRight size={18} aria-hidden="true" /><span>算子 B：依赖 A</span></div>
        <div><span>独立算子 C</span><span className="pipeline-process-wait">可与 A 交错发射</span></div>
      </div>
      <div className="pipeline-shared-resource"><strong>A 与 C 共用设备资源</strong><span>执行单元 · 寄存器 · 存储带宽</span></div>
      <figcaption>B 必须等 A 的结果；C 没有该数据依赖，但与 A 并发时仍可能降速。发射顺序和资源预算要一起核对。</figcaption>
    </figure>
    <p className="pipeline-model-note">计算通信重叠也可能产生设备内争用，可在<Link to={pipelineCategoryHref("compute-communication", "guide")}>计算与通信流水的交互图</Link>中切换“资源争用”观察这一现象。</p>
  </section>;
}

function PipelineStageFigure() {
  return <section className="pipeline-experiment" aria-labelledby="pipeline-stage-title">
    <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">相邻阶段推进示意</p><h3 id="pipeline-stage-title">前一阶段处理 B，后一阶段处理 A</h3></div><Network size={25} aria-hidden="true" /></header>
    <figure className="pipeline-stage-figure" aria-label="两个微批在相邻设备阶段同时推进示意">
      <div className="pipeline-stage"><strong>设备 1 · 阶段 1</strong><span>微批 B 的计算</span><small>微批 A 的输出已发送</small></div>
      <div className="pipeline-stage-transfer"><ArrowRight size={24} aria-hidden="true" /><span>按微批匹配传输</span></div>
      <div className="pipeline-stage"><strong>设备 2 · 阶段 2</strong><span>微批 A 的计算</span><small>收到 B 后再处理 B</small></div>
      <figcaption>两个设备可以同时处理不同微批；每个微批仍按阶段顺序推进。阶段耗时不均会带来等待，消息和有效行还需正确匹配。这是执行过程示意，不是硬件性能结果。</figcaption>
    </figure>
    <p className="pipeline-model-note">集合通信还要求同组参与方按约定推进，与这里的阶段间传输分别核对。</p>
  </section>;
}

export default function PipelineReorderingGuide({ category }: { category: PipelineCategory }) {
  const problems = getPipelineCategoryProblems(category);
  return <div className="pipeline-guide" aria-label={category.title + "导引"}>
    <section className="pipeline-intro">
      <p className="pipeline-eyebrow">PIPELINE REORDERING · 本类导引</p>
      <h2>{category.title}</h2>
      <p className="pipeline-guide-question">{category.question}</p>
      <p>{category.introduction}</p>
      <ul className="pipeline-guide-methods">{category.methods.map(method => <li key={method}><CircleCheck size={17} aria-hidden="true" /><span>{method}</span></li>)}</ul>
      <p className="pipeline-model-note"><strong>采用前核对：</strong>{category.boundary}</p>
    </section>

    <PipelineGlossary category={category} />
    {category.id === "host-device" && <><PipelineHostDeviceFigure /><PipelineBufferFigure /></>}
    {category.id === "compute-communication" && <><PipelineDependencyFigure /><PipelineOverlapExperiment /></>}
    {category.id === "operator" && <PipelineOperatorFigure />}
    {category.id === "cross-device" && <><PipelineStageFigure /><PipelineStageExperiment /></>}
    <PipelineEvaluationNotes category={category} />

    <section aria-labelledby="pipeline-questions-title">
      <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">从本类导引进入具体问题</p><h3 id="pipeline-questions-title">{category.title}有哪些问题与进展？</h3></div><Link to={pipelineCategoryHref(category.id, "analysis")}>查看本类剖析</Link></header>
      <p className="pipeline-category-coverage">{category.coverage}</p>
      <div className="pipeline-question-grid">{problems.map(problem => <Link
        className="pipeline-question-card" key={problem.id}
        to={PIPELINE_PATH + "?view=analysis&problem=" + problem.id + "&category=" + category.id}
      ><span className="pipeline-question-tag">{problem.shortTitle}</span><h4>{problem.title}</h4><p>{problem.gap.keyTakeaway}</p><span className="pipeline-question-meta">{problem.papers.length > 0 && (problem.papers.length + " 篇论文 · ")}{problem.prs.length} 条 PR<span>查看剖析</span></span></Link>)}</div>
    </section>

    <section className="pipeline-boundaries" aria-labelledby="pipeline-boundaries-title">
      <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">贯穿四类的正确性与收益约束</p><h3 id="pipeline-boundaries-title">每次重排，都要同时回答三个问题</h3></div></header>
      <div className="pipeline-boundary-grid">
        <article><h4>输入真的就绪了吗？</h4><p>消费者只能读取本步已完成的结果。主机提前构建下一步时，前一步尚在上传的元数据也必须继续保留。</p></article>
        <article><h4>资源足够同时执行吗？</h4><p>计算和通信可能争用执行单元与带宽。对比串行、只拆批、拆批并重叠，才能区分隐藏等待与并发降速。</p></article>
        <article><h4>各卡能按同一协议推进吗？</h4><p>空闲卡、填充行与不同图桶都有具体规则。先保持通信参与和顺序一致，再评估本地执行的调整空间。</p></article>
      </div>
    </section>

    <aside className="pipeline-reading-note">
      <BookOpen size={21} aria-hidden="true" /><div><h3>与图重放结合看</h3><p>图重放复用捕获的任务和依赖，减少重复提交；流水线重排关注任务何时执行、怎样交叠。把重排计划放进图中，还要核对捕获能力、动态状态与流间依赖。</p><Link to="/topics/aclgraph">阅读 ACL Graph 导引</Link><Link to={pipelineCategoryHref(category.id, "analysis")}>进入本类专题剖析</Link></div>
    </aside>
  </div>;
}
