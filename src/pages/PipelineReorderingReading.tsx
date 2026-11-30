import { Link } from "react-router-dom";
import { PIPELINE_CATEGORIES, pipelineCardHref, getPipelineCategoryProblems, pipelineCategoryHref, type PipelineCategory } from "./pipeline-reordering";

const reading: Record<string, { terms: [string, string][]; observe: string; baseline: string; metrics: string }> = {
  "host-device": {
    terms: [["在途批次", "主机已准备、尚未全部完成的工作批次。深度增加也会延长输入与暂存的存活时间。"], ["异步拷贝", "发起拷贝后主机可继续工作，但源数据仍需保留到拷贝完成。"]],
    observe: "先看设备空闲是否在等主机准备、调度或输入上传，再区分吞吐瓶颈与数据覆盖错误。",
    baseline: "固定模型、输入轨迹和异步模式，比较原有深度与调整后的深度；正确性修复单独做跨步回归。",
    metrics: "主机往返、设备步长、输入就绪等待、主机暂存峰值，以及端到端和尾部延迟。",
  },
  "compute-communication": {
    terms: [["微批", "从一批输入中取出、可独立推进的一部分。不同请求或不同微批的独立性必须先确认。"], ["重叠", "一类资源工作时推进另一项独立工作；它不解除同一微批内部的结果依赖。"]],
    observe: "确认通信期间计算是否空闲、另一微批的输入是否已经就绪，再看重叠时算子是否被争用拖慢。",
    baseline: "比较不拆批、只拆批、拆批并重叠；同时固定词元量、精度、KV 预算和图执行模式。",
    metrics: "整步耗时、计算与通信的重叠区间、拆批开销、服务吞吐、TTFT 与生成间隔。",
  },
  operator: {
    terms: [["发射顺序", "运行时把就绪算子提交到设备的先后次序；多条流也要保留数据和事件依赖。"], ["资源预算", "限制并发任务占用的执行单元或其他资源，避免它们相互拖慢。"]],
    observe: "把没有数据依赖和可以高效并发分开判断，检查并发是否增加算子耗时或阻塞后续任务。",
    baseline: "比较原有串行顺序、静态交错顺序和资源限额；先做成对并发剖析，再测完整请求。",
    metrics: "单独与并发算子耗时、关键路径、带宽与执行资源占用，以及端到端回退场景。",
  },
  "cross-device": {
    terms: [["流水并行（PP）", "按模型层划分阶段，不同微批可在相邻阶段同时推进；本微批仍须按阶段顺序执行。"], ["张量并行（TP）", "多设备共同计算同一层的不同分片，通常通过集合通信合并结果；其约束与 PP 阶段传输不同。"], ["流水空泡", "阶段因上游结果未到、工作量不均或启动排空而等待的区间。"], ["TTFT / TPOT / TBT", "TTFT 是首词元延迟；TPOT 常为请求的平均输出词元耗时，TBT 为相邻生成词元间隔。平均值与分位数、请求级与词元级口径不能混用。"]],
    observe: "分别排查 Prefill 长度差异、Prefill/Decode 混合和 Decode 请求数失衡，再核对消息顺序与有效行。",
    baseline: "先使用调好块长的静态 PP，再比较动态块长和附加 Decode 再平衡；保留同版本 TP 对照与相同 SLO。",
    metrics: "阶段空闲、P90/P99 TTFT 与 TPOT/TBT、满足约束的请求速率（goodput）、KV 水位和被延迟请求的代价。",
  },
};

const comparisons = [
  ["pr-vllm-64145", "可配置在途深度", "用更多在途工作覆盖主机往返", "Runner V2；收益取决于主机/设备耗时差"],
  ["pr-vllm-66052", "每步独立暂存", "修复跨步索引覆盖竞态", "正确性修复；不能直接推定吞吐收益"],
  ["paper-zhu2025nanoflow", "细粒度拆批与流水搜索", "联合安排计算、访存、通信及资源份额", "拆批成本和并发干扰都要计入"],
  ["pr-vllm-63483", "纯 TP 双批次重叠", "在具体 Runner 路径交替推进两个微批", "图模式和并发不同可出现回退"],
  ["paper-chen2025opara", "干扰感知的发射顺序", "利用独立算子与资源互补", "实证为单设备 DNN；大模型服务需另验"],
  ["pr-vllm-ascend-19716", "WKV 与专家分发重叠", "提供重叠收益与投影变慢的工程现象", "冻结综述证据；服务基线有波动"],
  ["pr-vllm-ascend-19909", "按图容量限制重叠资源", "减少小形状任务对注意力的争用", "微基准结果；未确认多卡服务收益"],
  ["paper-hong2026flashoverlap", "分组就绪信号与数据重排", "让计算通信按可用数据细粒度衔接", "保持跨卡数据对应；硬件条件独立核对"],
  ["paper-zuo2025cloudmatrix384", "缓冲、完成信号与双流流水", "给出超节点专家通信的系统组织", "超节点部署条件不能直接外推"],
  ["pr-vllm-ascend-22200", "补齐空闲参与方通信", "避免参与缺失导致集合通信挂起", "同组通信规则；给定 A3 配置验证"],
  ["pr-vllm-66465", "分离真实行与本地图容量", "支持相邻 PP 阶段使用不同图桶", "阶段间尺寸约定；不等于集合通信可任意重排"],
  ["pr-vllm-ascend-20242", "屏蔽图填充行", "降低无效行引起的专家通信热点", "无填充配置仍有回退边界"],
  ["paper-agrawal2024sarathi", "固定预算的分块与混合批", "减少微批计算量差异和生成停顿", "预算权衡开销与延迟；历史部署基线"],
  ["paper-hwang2026pipeline", "动态分块与 Decode 再平衡", "随在线负载调整微批工作量", "强静态基线；部分请求尾延迟可能恶化"],
];

export function PipelineGlossary({ category }: { category: PipelineCategory }) {
  return <details className="pipeline-reading-detail">
    <summary>本类术语与阅读顺序</summary>
    <p>先确认等待发生在哪里，再读图理解执行安排，最后进入具体问题核对已有证据和适用条件。</p>
    <dl className="pipeline-glossary">{reading[category.id].terms.map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl>
  </details>;
}

export function PipelineEvaluationNotes({ category }: { category: PipelineCategory }) {
  const profile = reading[category.id];
  return <section className="pipeline-evaluation" aria-labelledby="pipeline-evaluation-title">
    <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">本页归纳 · 验证思路</p><h3 id="pipeline-evaluation-title">怎样判断这类优化是否有效？</h3></div></header>
    <div className="pipeline-evaluation-grid">{[
      ["观察等待位置", profile.observe], ["设置合理对照", profile.baseline], ["同时记录结果与代价", profile.metrics],
    ].map(([title, detail]) => <article key={title}><h4>{title}</h4><p>{detail}</p></article>)}</div>
  </section>;
}

export function PipelineMethodComparison({ category }: { category: PipelineCategory }) {
  const problems = getPipelineCategoryProblems(category);
  const cards = problems.flatMap(problem => [...problem.papers, ...problem.prs].map(card => ({ problem, card })));
  const rows = comparisons.flatMap(([id, method, progress, boundary]) => {
    const entry = cards.find(row => row.card.id === id);
    return entry ? [{ ...entry, method, progress, boundary }] : [];
  });
  return <details className="pipeline-reading-detail pipeline-comparison">
    <summary>本类方法对照 · {rows.length} 份材料</summary>
    <p>本页归纳，只对照机制与适用条件。不同年份、硬件、引擎和负载下的性能数字不直接排名；完整条件在材料详情中。</p>
    <div className="pipeline-comparison-scroll" role="region" tabIndex={0} aria-label="本类方法对照表，可横向滚动">
      <table><thead><tr><th scope="col">材料</th><th scope="col">怎样处理</th><th scope="col">已有进展</th><th scope="col">采用前核对</th></tr></thead>
        <tbody>{rows.map(({ problem, card, method, progress, boundary }) => <tr key={card.id}>
          <th scope="row"><Link to={pipelineCardHref(problem.id, card.id)} title={card.title}>{card.kind === "paper" ? card.title : card.repository + " #" + card.number}</Link></th>
          <td>{method}</td><td>{progress}</td><td>{boundary}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>;
}

export function PipelineReadingPagination({ category, section }: { category: PipelineCategory; section: "guide" | "analysis" }) {
  const index = PIPELINE_CATEGORIES.findIndex(item => item.id === category.id);
  const previous = PIPELINE_CATEGORIES[index - 1], next = PIPELINE_CATEGORIES[index + 1];
  return <nav className="pipeline-reading-pagination" aria-label="按分类继续阅读">
    {previous && <Link to={pipelineCategoryHref(previous.id, section)}><span>上一类</span><strong>{previous.title}</strong></Link>}
    {next && <Link to={pipelineCategoryHref(next.id, section)}><span>下一类</span><strong>{next.title}</strong></Link>}
  </nav>;
}
