import { useState } from "react";
import { Link } from "react-router-dom";
import "./slo-execution.css";

const issue = "https://github.com/intellistream/auto-research-report-website/issues/";
const questions = [
  ["long-prefill", "长文档一直不出首 token", "先看未命中缓存的输入有多长，再看专家权重在哪里。"],
  ["mixed-iterations", "输出到一半停住", "检查同一步里是否加入了另一个请求的长 Prefill。"],
  ["graph-padding", "批次变窄，多张卡却一起变慢", "对照真实行数与捕获行数，再找最后完成的专家。"],
  ["context-mix", "相同批宽，步时仍在变", "查看批内上下文长度与 KV 读取量，再算整答剩余时间。"],
] as const;

function RequestTimeline() {
  const [mixed, setMixed] = useState(false);
  const extra = mixed ? 30 : 0;
  const times = [80, 100, 120 + extra, 140 + extra];
  const intervals = times.slice(1).map((t, i) => t - times[i]);
  const last = times[times.length - 1];
  // All rows share a 170 ms axis. Segment widths are elapsed time, including idle time.
  const segments = [
    { duration: 20, kind: "wait", label: "到达并排队" },
    { duration: 60, kind: "prefill", label: "A 的 Prefill" },
    { duration: 20, kind: "decode", label: "Decode 1" },
    { duration: 20 + extra, kind: mixed ? "mixed" : "decode", label: mixed ? "Decode 2 与 B 的 Prefill 同批" : "Decode 2" },
    { duration: 20, kind: "decode", label: "Decode 3" },
  ];
  const metrics = [
    ["首 token · TTFT", times[0], 90],
    ["最慢间隔 · 最大 ITL", Math.max(...intervals), 40],
    ["整答完成 · 末 token", last, 160],
  ] as const;
  return <figure className="slo-timeline">
    <figcaption>同一条请求的用户与设备时间线</figcaption>
    <p>用户 A 提交一段报修记录，请模型提取工单编号。假设编号分四个 token 流式返回。开头 20 ms 用于到达和排队，设备再用 60 ms 处理输入并生成首 token。以下时间和时限均为教学设定。</p>
    <div className="slo-switch" role="group" aria-label="选择批内工作">
      <button type="button" aria-pressed={!mixed} onClick={() => setMixed(false)}>只有 A 的 Decode</button>
      <button type="button" aria-pressed={mixed} onClick={() => setMixed(true)}>中途加入 B 的 Prefill</button>
    </div>
    <div className="slo-plot">
      <strong>用户收到 token</strong>
      <div className="slo-axis" aria-label={`第 1 到第 4 个 token 分别在 ${times.join("、")} 毫秒到达`}>
        {times.map((t,i) => <span className="slo-tick" key={i} style={{ left: `${100*t/170}%` }}>{i+1}</span>)}
      </div>
      <strong>设备处理 A</strong>
      <div className="slo-track" aria-label="各段耗时">
        {segments.map(({duration,kind,label}) => <span key={label} className={`slo-bar slo-${kind}`}
          style={{ width: `${100*duration/170}%` }} title={`${label} · ${duration} ms`}/>)}
      </div>
      <div className="slo-scale"><span>发送 · 0 ms</span><span>170 ms</span></div>
    </div>
    <div className="slo-legend"><span>到达与排队</span><span>Prefill</span><span>Decode</span>{mixed && <span>混合批次</span>}</div>
    <div aria-live="polite" aria-atomic="true">
      <p>{mixed ? "B 加入第 2 个 Decode 步，同批工作比原来多花 30 ms。A 的第 3、4 个 token 都晚到 30 ms。" : "A 每轮读取已有 KV，算出下一个 token 并返回。三个 Decode 步各耗时 20 ms。"}</p>
      <p>四次到达为 <b>{times.join("、")} ms</b>。相邻到达间隔（ITL）为 {intervals.join("、")} ms。平均每个后续 token 的耗时（TPOT）为 ({last} − 80) ÷ 3 = <b>{(last-80)/3} ms</b>。</p>
      <dl className="slo-metrics">{metrics.map(([label,value,limit]) => <div key={label}><dt>{label}</dt>
        <dd><b>{value} ms</b><span>{value <= limit ? "达标" : "超时"} · 上限 {limit} ms</span></dd></div>)}</dl>
    </div>
  </figure>;
}

export default function SloExecutionGuide() {
  return <article className="slo-guide">
    <section><h2>读完输入，再逐个输出</h2>
      <p>模型先做 Prefill，一起处理尚未缓存的输入，并保存后续注意力要读的键和值（KV）。首 token 出现后，普通自回归 Decode 每步用上一步的结果生成下一个 token。一个 token 是文本片段，可能只占一个词的一部分。</p>
      <RequestTimeline />
    </section>
    <section><h2>同一个停顿，三种时限</h2>
      <p>聊天用户能分别感到开头的等待和回答中途的停顿。TTFT 从客户端发出请求算到收到首 token，包含排队与传输。单次 ITL 衡量两次相邻 token 到达的间隔。请求的 TPOT 把首 token 之后的总时长除以剩余 token 数；只输出一个 token 时没有这项平均值。</p>
      <p>工具若要等完整 JSON 才能继续，关心的是发送到收到完整结果的时间。图中末 token 即完成时刻，假设流式传输逐 token 交付，没有额外的收尾耗时。真实服务可能把多个 token 合在一次网络返回里，测量时要记录返回粒度。</p>
      <p>判断整答达标率，要逐条检查截止时间，再用按时完成的请求数除以同批统计的请求总数。若还要求首 token 和每个间隔都达标，同一条请求须同时满足三项。P99 ITL 则是所选间隔的第 99 百分位，长回答会贡献更多间隔。</p>
    </section>
    <section><h2>放大一个 Decode 步，看哪张卡最后完成</h2>
      <p>如果 A 由多张卡一起服务，模型的一层可能把不同 token 交给不同的专家，再合并结果。合并要等最慢的专家算完。设备记录里很长的一段“合并”，可能包含其他卡等它的时间。</p>
      <ol className="slo-flow">
        <li><strong>补行</strong>实际批宽小于图容量，引擎填入占位行来重放同一张图。</li>
        <li><strong>分派</strong>相同的占位输入可能选中同一专家，给一张卡多派了工作。</li>
        <li><strong>合并</strong>先算完的卡等待慢卡，这一层晚结束，下一 token 才可能晚到。</li>
      </ol>
      <p>在昇腾 MC2 的一组实测中，并发 9 时有 8 个填充行。屏蔽后最慢卡的专家矩阵乘从 491 降至 353 微秒，作者观察到请求 TPOT 同时缩短。整图仍按原尺寸重放。<Link to="?view=analysis&problem=graph-padding&card=pr-20242">查看模型、并行配置和无填充对照 →</Link></p>
    </section>
    <section><h2>沿着慢的一步找原因</h2>
      <div className="slo-questions">{questions.map(([id,label,description]) => <Link key={id} to={`?view=analysis&problem=${id}`}><strong>{label} →</strong><span>{description}</span></Link>)}</div>
    </section>
    <section><h2>相邻专题</h2>
      <p>批次形成之前，<a href={issue+"132"}>请求调度 #132</a>讨论选哪些请求。进入执行后，可用<a href={issue+"118"}>推理优化定位 #118</a>找到慢的一步，再到<a href={issue+"119"}>算子优化 #119</a>核查单个算子的实现。</p>
      <p><Link to="/topics/aclgraph">ACL Graph</Link>解释如何捕获和重放固定形状。<Link to="/topics/distributed-inference-control-plane">分布式推理控制平面</Link>收录了 P/D 分离中的 KV 交接，也可读 <a href="https://docs.vllm.ai/en/v0.31.0/features/disagg_prefill/">vLLM 的 P/D 分离说明</a>。一次验证可产生多个 token 时，步时与输出间隔的关系见<Link to="/topics/speculative-decoding">投机解码</Link>。</p>
    </section>
  </article>;
}
