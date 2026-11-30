import { useState } from "react";
import { buildStageSchedule } from "./pipeline-reordering";

export default function PipelineStageExperiment() {
  const [batches, setBatches] = useState(4);
  const [middle, setMiddle] = useState(3);
  const durations = [3, middle, 3];
  const schedule = buildStageSchedule(durations, batches);
  const idlePercent = Math.round((1 - schedule.utilization) * 100);
  return <section className="pipeline-experiment" aria-labelledby="pipeline-stage-experiment-title">
    <header className="pipeline-section-heading"><div><p className="pipeline-eyebrow">交互示意 · 三个阶段，一轮独立微批</p><h3 id="pipeline-stage-experiment-title">微批数和慢阶段怎样影响流水空泡？</h3></div></header>
    <p>每个微批依次经过三个阶段。前一阶段完成本微批后，后一阶段才可接手；同一阶段每次只处理一个微批。</p>
    <div className="pipeline-scenario-tabs" role="group" aria-label="阶段耗时预设">
      <button type="button" aria-pressed={middle === 3} onClick={() => setMiddle(3)}>均衡阶段</button>
      <button type="button" aria-pressed={middle === 6} onClick={() => setMiddle(6)}>中间阶段较慢</button>
    </div>
    <div className="pipeline-experiment-control"><label htmlFor="pipeline-stage-batches">独立微批数</label><input id="pipeline-stage-batches" type="range" min={1} max={8} value={batches} onChange={e => setBatches(Number(e.target.value))} /><output htmlFor="pipeline-stage-batches">{batches} 个</output></div>
    <div className="pipeline-experiment-control"><label htmlFor="pipeline-stage-duration">中间阶段耗时</label><input id="pipeline-stage-duration" type="range" min={1} max={8} value={middle} onChange={e => setMiddle(Number(e.target.value))} /><output htmlFor="pipeline-stage-duration">{middle} 时间单位</output></div>
    <figure className="pipeline-stage-timeline">
      <div className="pipeline-chart-scroll" role="region" tabIndex={0} aria-label="三阶段流水时间线，可横向滚动">
        <div className="pipeline-stage-chart">
          <div className="pipeline-chart-axis"><span>时间</span><div>{Array.from({ length: 5 }, (_, i) => <span key={i} style={{ left: i * 25 + "%" }}>{Number((schedule.total * i / 4).toFixed(1))}</span>)}</div></div>
          {durations.map((duration, stage) => <div className="pipeline-chart-row" key={stage}>
            <span className="pipeline-lane-label">阶段 {stage + 1}</span>
            <div className="pipeline-track">{schedule.tasks.filter(task => task.stage === stage).map(task => <span
              className={"pipeline-task pipeline-stage-task pipeline-stage-batch-" + task.batch % 4}
              key={task.batch} style={{ left: task.start / schedule.total * 100 + "%", width: duration / schedule.total * 100 + "%" }}
              title={"阶段 " + (stage + 1) + " · 微批 M" + (task.batch + 1) + "：" + task.start + "–" + task.end}
            >M{task.batch + 1}</span>)}</div>
          </div>)}
        </div>
      </div>
      <figcaption>M1、M2…表示独立微批；空白是阶段等待，包括启动、排空及阶段失衡带来的空闲。</figcaption>
    </figure>
    <div className="pipeline-stage-results" aria-live="polite" aria-atomic="true">
      <div><span>逐微批串行完成</span><strong>{schedule.serialTotal} <small>时间单位</small></strong></div>
      <div><span>流水完成</span><strong>{schedule.total} <small>时间单位</small></strong></div>
      <div><span>阶段空闲占比</span><strong>{idlePercent}%</strong></div>
    </div>
    <p className="pipeline-model-note">教学模型，非硬件实测。各阶段耗时固定，未计传输、组批、KV 容量及自回归反馈；微批来自同一轮中可独立推进的输入。滑杆改变微批数量，不表示把固定工作量拆成更多份。空闲占比按三个阶段从开始到全部完成的总可用时间计算，不能当作 GPU 实测利用率。</p>
  </section>;
}
