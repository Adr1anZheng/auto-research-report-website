import { useState } from "react";
import { Link } from "react-router-dom";
import { CONTEXT_DOC_URL, PARALLEL_DOC_URL, DISTRIBUTED_PARALLEL_PATH as path } from "./distributed-parallel";

const sections = [
  ["split", "01 · 先看切分对象"], ["topology", "02 · 再看设备之间"],
  ["timeline", "03 · 多卡为何未必更快"], ["context", "04 · 长上下文的边界"],
] as const;

export function illustrativeStep(compute: number, devices: number, communication: number, overlap: number) {
  const local = compute / devices;
  const hidden = Math.min(local, communication) * overlap;
  return { local, hidden, total: local + communication - hidden };
}

function Timeline() {
  const [phase, setPhase] = useState("prefill");
  const [network, setNetwork] = useState("fast");
  const [overlap, setOverlap] = useState(0);
  const compute = phase === "prefill" ? 16 : 4;
  const communication = network === "fast" ? 1 : 6;
  const { local, hidden, total } = illustrativeStep(compute, 2, communication, overlap / 100);
  const scale = Math.max(compute, total);
  return <section className="parallel-experiment" aria-labelledby="parallel-timeline">
    <h2 id="parallel-timeline" tabIndex={-1}>03 · 多卡为何未必更快</h2>
    <p>只看一段可均分的计算与一次必要通信。改变假设，观察缩短的计算是否被等待抵消。</p>
    <div className="parallel-controls">
      <label>教学计算场景<select value={phase} onChange={event => setPhase(event.target.value)}><option value="prefill">Prefill 式大块计算 · 16 ms</option><option value="decode">Decode 式小步计算 · 4 ms</option></select></label>
      <label>教学通信开销<select value={network} onChange={event => setNetwork(event.target.value)}><option value="fast">低开销链路 · 1 ms</option><option value="slow">高开销链路 · 6 ms</option></select></label>
      <label>假设可重叠比例 · {overlap}%<input aria-label="假设可重叠比例" type="range" min="0" max="100" step="25" value={overlap} onChange={event => setOverlap(Number(event.target.value))} /></label>
    </div>
    <div className="parallel-time-legend"><span className="parallel-compute">计算</span><span className="parallel-comm">通信</span><span>横轴：同一时间比例；条带相交表示重叠</span></div>
    <div className="parallel-time-row"><span>单卡基线</span><div className="parallel-track" aria-hidden="true"><i className="parallel-compute" style={{ width: `${compute / scale * 100}%` }} /></div><strong>{compute.toFixed(1)} ms</strong></div>
    <div className="parallel-time-row"><span>两卡协作</span><div className="parallel-track parallel-track-double" aria-hidden="true"><i className="parallel-compute" style={{ width: `${local / scale * 100}%` }} /><i className="parallel-comm" style={{ left: `${(local - hidden) / scale * 100}%`, width: `${communication / scale * 100}%` }} /></div><strong>{total.toFixed(1)} ms</strong></div>
    <p className="parallel-result" role="status">教学段耗时 {total.toFixed(1)} ms · 相对单卡 {total < compute ? "加快" : total > compute ? "变慢" : "相同"} · 比值 {(compute / total).toFixed(2)}×</p>
    <details><summary>展开假设与计算边界</summary><p>所有数字均为虚构，单位 ms。假设模型能放入单卡，计算理想均分为 C/2；两卡通信耗时 K；最多隐藏 r × min(C/2, K)，因此 T = C/2 + K − r × min(C/2, K)。未计入排队、启动、内存带宽竞争、尾部依赖及其他模型层。Prefill/Decode 标签只表示计算粒度直觉，并非实际模型的测量值。</p><p>r 是人为假设，不是任意可调的生产参数。实际重叠需要块级数据就绪、通信协议匹配和足够执行资源；下一步若依赖全部通信结果，就不能按此公式隐藏整段等待。图示既不预测 TP=2 的性能，也不推荐部署配置。</p></details>
    <Link to={`${path}?view=analysis&problem=p2`}>深入：通信压缩与细粒度重叠的证据</Link>
  </section>;
}

export default function DistributedParallelGuide() {
  return <article className="parallel-guide">
    <div className="parallel-intro"><p className="parallel-kicker">ONE MODEL · MULTIPLE DEVICES</p><h2>一份模型，为什么需要多张卡协作？</h2><p>一张卡装不下，或者一次执行太慢时，我们会尝试把模型和状态分开。下一步的问题是：谁计算哪一部分、谁持有哪段 KV、结果又在哪里汇合？设备增加，数据交换与等待也随之出现。</p><p className="parallel-scope">首期聚焦大模型推理内部的跨卡、跨节点执行。先建立切分与通信的直觉，再按四个问题阅读论文与工程修复。</p></div>
    <nav className="parallel-guide-nav" aria-label="导引章节">{sections.map(([id, label]) => <button key={id} type="button" onClick={() => { const target = document.getElementById(`parallel-${id}`); target?.focus({ preventScroll: true }); target?.scrollIntoView({ block: "start", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }}>{label}</button>)}</nav>

    <section aria-labelledby="parallel-split"><h2 id="parallel-split" tabIndex={-1}>01 · 先看切分对象</h2><p>用一个只有四层的假想 Transformer 看三种切法。图中每个格子代表工作或状态的归属，不代表真实张量形状与耗时。</p>
      <div className="parallel-split-grid">
        <figure><h3>TP · 同层张量切分</h3><div className="parallel-matrix" role="img" aria-label="张量并行示意：四层各分为A卡和B卡两片，每层可能需要合并分片结果">{[1,2,3,4].map(layer => <div key={layer}><span>L{layer} · A 片</span><span>L{layer} · B 片</span></div>)}</div><figcaption>每张卡参与每一层。减少单卡权重和计算量，同时引入层内集合通信；具体通信由切分维度决定。</figcaption></figure>
        <figure><h3>PP · 按模型层切分</h3><div className="parallel-pipeline" role="img" aria-label="流水线并行示意：A卡处理第1至2层，再把激活传给处理第3至4层的B卡"><span>A 卡 · L1 → L2</span><b>↓ 激活传输</b><span>B 卡 · L3 → L4</span></div><figcaption>每张卡持有部分层。微批按序通过各阶段；不同微批可同时处在不同阶段。</figcaption></figure>
        <figure><h3>CP · 按上下文切分</h3><div className="parallel-context" role="img" aria-label="上下文并行示意：A卡持有token1至4，B卡持有token5至8，注意力跨分片依赖需要交换数据"><span>A 卡 · token 1–4</span><span>B 卡 · token 5–8</span><b>↔ 注意力跨分片依赖</b></div><figcaption>沿 token 维分担查询计算或 KV 状态。必须处理因果遮罩、跨片注意力和输出还原。</figcaption></figure>
      </div>
      <p>DP 通常复制模型来处理不同请求；EP 把专家分布到设备，并通过路由交换 token。它们与 TP/PP/CP 可以组合，但 DP 不自动降低单请求模型容量，EP 的热点和 EPLB 由 MoE 专题讨论。</p>
      <p><strong>术语要落到实现。</strong>Megatron 训练论文的 sequence parallel 会把 LayerNorm、Dropout 等非 TP 区域的激活沿序列维切分；LoongServe 的 ESP 则面向服务中的注意力序列分片及动态并行度。不能仅凭 SP/CP 缩写判断通信和 KV 布局；本专题以各来源自己的定义为准。</p>
    </section>

    <section aria-labelledby="parallel-topology"><h2 id="parallel-topology" tabIndex={-1}>02 · 再看设备之间</h2><p>下图是两节点、每节点两卡的候选 TP=2、PP=2 布局。层内频繁交换优先放在低开销链路上，阶段之间传激活。它只说明映射思路，不证明该布局最优。</p>
      <figure className="parallel-topology"><div className="parallel-nodes" role="img" aria-label="两节点拓扑：节点1的卡0和卡1组成第一流水阶段的TP组；节点2的卡2和卡3组成第二阶段TP组；阶段之间通过节点间链路传激活">
        <div><h3>节点 1 · PP 阶段 0</h3><div className="parallel-device-row"><span>卡 0</span><b>↔ TP</b><span>卡 1</span></div><p>层 1–2 · 节点内链路</p></div><b className="parallel-node-link">激活 →<small>节点间链路</small></b><div><h3>节点 2 · PP 阶段 1</h3><div className="parallel-device-row"><span>卡 2</span><b>↔ TP</b><span>卡 3</span></div><p>层 3–4 · 节点内链路</p></div>
      </div><figcaption>真实机器还需核对 PCIe/NVLink、网卡亲和性、交换机与拥塞；Ascend 的 HCCS/HCCL 路径须单独验证，不能沿用 NCCL 测量。</figcaption></figure>
      <div className="parallel-collectives"><h3>交换的不只是字节，还有依赖</h3><dl><div><dt>AllReduce</dt><dd>各卡局部结果按求和等运算规约，每卡获得完整规约结果。</dd></div><div><dt>AllGather</dt><dd>把各卡已有分片拼接，让每卡获得完整张量。</dd></div><div><dt>ReduceScatter</dt><dd>规约之后分片，每卡仅保留结果的一部分。</dd></div></dl><p>粗略看，一次传输耗时由启动延迟与“字节数 / 有效带宽”共同决定；集合算法还涉及多轮交换与拓扑。接口带宽不能直接代替应用观测的有效带宽。</p></div>
      <p>vLLM 文档将节点内 TP、节点间 PP 作为部署起点，并讨论无 NVLink 等例外。<a href={PARALLEL_DOC_URL} target="_blank" rel="noreferrer">查看固定提交的官方说明</a> · <Link to={`${path}?view=analysis&problem=p1`}>进入布局与拓扑问题</Link></p>
    </section>

    <Timeline />

    <section aria-labelledby="parallel-pp"><h2 id="parallel-pp">PP 还要跨过慢阶段</h2><p>理想化的两阶段、三微批流水线如下：每阶段每微批耗时 1 个单位，忽略传输。完成需要 4 个单位；稳态吞吐由较慢阶段决定。微批越少，填充和排空所占比例越大。</p><figure className="parallel-pp-figure"><div role="img" aria-label="两阶段三微批流水时间线：阶段0依次运行微批A、B、C后空闲；阶段1先空闲再运行A、B、C"><div className="parallel-pp-row"><strong>阶段 0</strong><span>A</span><span>B</span><span>C</span><i>空闲</i></div><div className="parallel-pp-row"><strong>阶段 1</strong><i>空闲</i><span>A</span><span>B</span><span>C</span></div></div><figcaption>教学离散时间线，横向从左至右。这里的空闲是流水填充/排空，不是设备故障。</figcaption></figure><p>现实中层数相同，阶段耗时也可能不同。Prefill 大块计算、Decode KV 读取和首尾层开销都会改变平衡。请求数与微批配置还会改变等待；不能通过无限增加微批保证延迟收益。<Link to={`${path}?view=analysis&problem=p3`}>阅读 PP 在线推理研究</Link>。</p></section>

    <section aria-labelledby="parallel-context"><h2 id="parallel-context" tabIndex={-1}>04 · 长上下文的边界</h2><p>Prefill 处理许多新 token；Decode 每步生成少量 token，却要访问已有长 KV。PCP 侧重分担 Prefill 查询计算，DCP 侧重分散 Decode KV 与相关注意力工作。具体是否复制查询、汇集 KV 或合并局部输出，要看后端。</p><p>在所核读的 vLLM 文档里，DCP 使用已有 TP 组内设备进一步切分 KV，不额外乘一组卡；PCP 的设备组织则依实现而定。不要将 LoongServe 的弹性序列并行或 Ascend 的 PCP 分派直接等同于这个接口。<a href={CONTEXT_DOC_URL} target="_blank" rel="noreferrer">查看固定提交的 PCP/DCP 定义与限制</a>。</p>
      <div className="parallel-edge"><h3>一个小请求，暴露大并行度的边界</h3><p>假设 3 个有效查询被交给 4 个 rank，某个 rank 可能获得 0 个查询。它不能把“没有本地计算”误认为“不再参与必要通信”，即使张量保留 padding，也要依据实际有效查询数判断算子能否分派。尾块还要恢复原 token 顺序，并让遮罩、索引与缓冲预留一致。</p><p>这是正确性示意，不是 #23597 的完整实现。<Link to={`${path}?view=analysis&problem=p4`}>逐项核对 ShardQ、PCP 尾块与空查询修复</Link>。</p></div>
    </section>

    <section className="parallel-reading"><h2>带着同一组条件比较结果</h2><p>记录模型与精度、硬件互连、TP/PP/CP、输入输出长度、批量/并发和基线；分别比较 TTFT、每 token 延迟与吞吐，并观察峰值显存及各 rank 等待。来源中的“最高加速”只对应其试验范围；本专题没有执行 GPU/NPU 复验。</p><nav aria-label="相邻专题"><Link to="/topics/inference-diagnosis">推理优化定位</Link><Link to="/topics/distributed-inference-control-plane">分布式推理控制面</Link><Link to="/topics/aclgraph?view=analysis&problem=p4">ACL Graph：图执行与多卡一致性</Link><a href="https://github.com/intellistream/auto-research-report-website/issues/99" target="_blank" rel="noreferrer">#99 流水线执行重排</a></nav><p>单卡算子、请求调度、KV 复用/量化、MoE EPLB 与 SLO 专项优化由相邻专题主讲。本页在执行内部分片与通信处与它们衔接。</p><Link className="parallel-next" to={`${path}?view=analysis`}>进入专题剖析 →</Link></section>
  </article>;
}
