import { ArrowDown, ArrowRight, ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { rsiAnalysisPath, rsiProblemGroups, rsiResearchCutoff, rsinferRepository, rsinferSource } from "./rsi-analysis";
import "./rsi-guide.css";

const changeBench = [
  { engine: "RSInfer 热更新", seconds: 1.41 },
  { engine: "SGLang 0.5.23 重启", seconds: 67.40 },
  { engine: "vLLM 0.26.0 重启", seconds: 96.85 },
];

type Reading = {
  problem: string;
  detail: string;
  works: readonly (readonly [name: string, card: string])[];
};

const operatorReading: readonly Reading[] = [
  {
    problem: "kernel-search",
    detail: "根据编译、数值与设备计时选择下一轮，积累通过的代码和失败记录。",
    works: [["ForgeKernel", "forgekernel"], ["JustGoal", "justgoal"], ["KernelFoundry", "kernelfoundry"], ["CUDA Agent", "cuda-agent"], ["KernelSeek", "kernelseek"], ["Houmao", "houmao"]],
  },
  {
    problem: "kernel-integration",
    detail: "在强基线与留出形状上验算，再测候选接回引擎后的分派、回退和服务性能。",
    works: [["Atrex-Bench / AKA", "atrex"], ["AutoTuneBench", "autotunebench"], ["SOL-ExecBench", "sol-execbench"], ["FlashInfer-Bench", "flashinfer-bench"], ["KernelOPT", "kernelopt"], ["Kernel-Smith", "kernel-smith"]],
  },
  {
    problem: "kernel-portability",
    detail: "用新设备复测分块、访存和并行策略。昇腾还要联调主机 tiling 和设备核。",
    works: [["MetaInfer", "metainfer"], ["GEAK", "geak"], ["KernelEvolve", "kernelevolve"], ["AscendOptimizer", "ascendoptimizer"], ["EvoKernel", "evokernel"]],
  },
];

const frameworkReading: readonly Reading[] = [
  {
    problem: "engine-architecture",
    detail: "从实测定位热点。SEIS 跨轮继承代码，EngineTailor 让可运行方案在多个最小完整引擎之间复用。",
    works: [["SEIS", "seis"], ["EngineTailor", "enginetailor"], ["Herschel", "herschel"], ["VibeServe", "vibeserve"], ["WeaveLayer", "weavelayer"], ["RoofLang", "rooflang"]],
  },
  {
    problem: "live-state",
    detail: "区分可重载代码和常驻状态，在各 rank 一致后恢复流量。切换失败时撤回或恢复。",
    works: [["RSInfer 技术报告", "rsinfer-paper"], ["跨重载前缀缓存", "rsinfer-5"]],
  },
  {
    problem: "acceptance",
    detail: "用搜索策略与仿真节约真机时间，再用留出请求独立核对输出、Goodput 与长短请求的延迟。",
    works: [["A2Optimizer", "a2optimizer"], ["Arbor", "arbor"], ["Simthesizer", "simthesizer"], ["SWE-Serve", "swe-serve"], ["DistServe", "distserve"]],
  },
];

function ReadingLinks({ group, items }: { group: (typeof rsiProblemGroups)[number]; items: readonly Reading[] }) {
  return <div className="rsi-notes rsi-reading">
    {group.problems.map(({ id, shortTitle }) => {
      const reading = items.find(item => item.problem === id);
      if (!reading) return null;
      return <div key={id}>
        <h3><Link to={rsiAnalysisPath(id)}>{shortTitle} <ArrowUpRight size={15} aria-hidden="true" /></Link></h3>
        <p>{reading.detail}</p>
        <ul aria-label={`${shortTitle}的代表工作`}>
          {reading.works.map(([name, card]) => <li key={card}><Link to={rsiAnalysisPath(id, card)}>{name}</Link></li>)}
        </ul>
      </div>;
    })}
  </div>;
}

export default function RsiGuide() {
  const [operators, framework] = rsiProblemGroups;
  return <article className="rsi-guide" aria-label="推理引擎自进化导引">
    <p className="rsi-guide-intro">RSI（Recursive Self-Improvement，递归自优化）用实测反馈持续改进推理引擎。Agent 或工程师带着已验收的代码、测量和失败记录进入下一轮。</p>

    <section className="rsi-guide-section" aria-labelledby="rsi-operators-heading">
      <h2 id="rsi-operators-heading">{operators.title}</h2>
      <p>从内核实现出发，用真实张量形状和设备反馈搜索候选，最后在引擎的请求路径上验证。</p>
      <ReadingLinks group={operators} items={operatorReading} />
      <figure className="rsi-figure">
        <div className="rsi-unit-pair rsi-kernel-results">
          <div><strong>4.78×</strong><span>SGLang 解码元数据算子在指定形状的加速</span></div>
          <div><strong>−0.35% 至 +1.75%</strong><span>同一改动在 24 个服务测点的延迟改善幅度</span></div>
        </div>
        <figcaption>Kernel-Smith 在 H200 上分别测量元数据算子和 Llama-3.1-8B-Instruct 服务。 <Link to={rsiAnalysisPath("kernel-integration", "sglang-20778")}>合入 PR 与实验条件 <ArrowUpRight size={14} aria-hidden="true" /></Link></figcaption>
      </figure>
      <p>RSInfer 也在 <code>optimized-deepinfer</code> 分支接入了 AKA 为 SM100 搜索的 Prefill 实现。 <a href={`${rsinferSource}/.claude/skills/optimize-kernels-with-aka/SKILL.md`} target="_blank" rel="noreferrer">AKA 集成说明 ↗</a></p>
    </section>

    <section className="rsi-guide-section" aria-labelledby="rsi-framework-heading">
      <h2 id="rsi-framework-heading">{framework.title}</h2>
      <p>把调度、缓存、通信与执行路径一起优化。从线上瓶颈形成候选，经更新、测量与独立验收后再作为新起点。</p>
      <ReadingLinks group={framework} items={frameworkReading} />

      <div className="rsi-framework-figures">
        <figure className="rsi-figure">
          <div className="rsi-architecture">
            <div className="rsi-core">
              <strong>RSInfer 微内核</strong>
              <span>规划重载、提交和撤回</span>
            </div>
            <ArrowDown size={20} aria-hidden="true" />
            <div className="rsi-unit-pair">
              <div><strong>逻辑单元</strong><span>调度、模型层与算子</span></div>
              <div><strong>状态单元</strong><span>权重、KV 池与通信组</span></div>
            </div>
          </div>
          <figcaption>逻辑按声明的接口访问状态。切换时按依赖决定复用、重录图、排空或迁移状态。 <a href={rsinferRepository} target="_blank" rel="noreferrer">RSInfer 项目 ↗</a></figcaption>
        </figure>
        <figure className="rsi-figure rsi-benchmark">
          <div className="rsi-benchmark-label">改 FCFS 策略到恢复服务的耗时</div>
          <ul>
            {changeBench.map(({ engine, seconds }) => <li key={engine}>
              <span>{engine}</span>
              <div className="rsi-benchmark-track" aria-hidden="true"><div style={{ width: `${seconds}%` }} /></div>
              <strong>{seconds.toFixed(2)} s</strong>
            </li>)}
          </ul>
          <figcaption>1×SM100，Qwen3.8-27B BF16、TP1，空闲引擎，权重文件已在页缓存。各组 5 次取中位数。 <a href={`${rsinferSource}/doc/evaluations/reload-time-vs-vllm-sglang.md`} target="_blank" rel="noreferrer">原始测试口径 ↗</a></figcaption>
        </figure>
      </div>
    </section>

    <footer className="rsi-guide-footer">
      <small>检索截至 <time dateTime={rsiResearchCutoff}>{rsiResearchCutoff}</time></small>
      <Link className="rsi-next" to={rsiAnalysisPath()}>进入专题剖析 <ArrowRight size={18} aria-hidden="true" /></Link>
    </footer>
  </article>;
}
