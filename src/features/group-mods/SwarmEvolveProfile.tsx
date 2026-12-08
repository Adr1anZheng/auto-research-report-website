import { Link } from "react-router-dom";
import { Badge, External } from "./components";
import { groupHref, kindLabels } from "./selectors";
import { inferenceStageNames } from "./stages";
import { swarmEvolve } from "./swarmevolve";

const repo = "https://github.com/vLLM-HUST/vllm-hust-swarmevolve";
const q32 = repo + "/blob/9cb64b20efabeae31fc2c10669289fddf1ef3ee3/test-evidence/dev10-q32-32032-20261203/README.md";
const pairs = repo + "/blob/b5bbf46dc3dc255706e15c86f0430be26e7b5731/test-evidence/convex14-nine-pairs-20261207/README.md";

export function SwarmEvolveCard({ query }: { query: URLSearchParams }) {
  return <article className="gm-card">
    <div className="gm-card-top"><Badge>{kindLabels.runtime_mod}</Badge><Badge>{swarmEvolve.eligibilityLabel}</Badge></div>
    <h3><Link to={groupHref(swarmEvolve.componentId, query, {view: "overview", relation: null, question: null})}>{swarmEvolve.displayName}</Link></h3>
    <p className="gm-card-summary">{swarmEvolve.problemSummary}</p>
    <p className="gm-card-meta">{inferenceStageNames.decode} · 潜空间自进化搜索</p>
  </article>;
}

export function SwarmEvolveProfile({ back }: { back: string }) {
  return <div className="gm-profile">
    <Link className="gm-back" to={back}>返回 MOD 目录与筛选</Link>
    <section className="gm-panel"><h2>多条思路怎样变成一份程序</h2>
      <p>从已有程序和评分出发，论文配置让十个群各探索 45 条分支。每条分支把模型上一步的隐藏向量用作下一步输入，连续推进 40 步。每群按差异保留 30 条，把它们的注意力缓存交给模型，生成一份可执行的程序。评分器运行程序并把结果写回档案，供下一轮挑选。</p>
      <External href="https://arxiv.org/html/2611.08483v1">SwarmEvolve 论文与算法</External>
    </section>
    <section className="gm-panel"><h2>为什么归入「循环生成」（Decode）</h2>
      <p>八个环节按 MOD 改动发生的位置划分。普通 Decode 每步选出一个 token 作为下一步的输入。这个 MOD 在分支探索时改用隐藏向量推进下一步，随后用入选分支的状态继续生成程序。选择父程序、运行评分器和管理多轮搜索属于外围流程。</p>
      <h3>接入 vLLM-HUST 后改了什么</h3>
      <p>通过 Manager 启用实验请求路径，普通请求沿用宿主执行方式。分支推进时把隐藏状态留在 NPU，常规运行关闭逐步全量读回审计。筛选后只交接入选分支的缓存。混合注意力模型还需要恢复 GDN 的递归状态，连续位置成块回放，减少逐位置调用。</p>
      <div className="gm-actions"><External href={repo + "/pull/12"}>启停与回退</External><External href={repo + "/pull/18"}>运行时优化</External><External href={repo + "/pull/20"}>R11 SDK 接入与实机回执</External></div>
    </section>
    <section className="gm-panel"><h2>速度和解题效果</h2>
      <p><strong>单题耗时。</strong>双 910B2 上，MMLU-Pro q32 的一次热态对照中，原始 Swarm 用时 1,058.71 秒，优化 rollout 和 GDN 后为 219.49 秒，修复版 dev10 为 140.88 秒。相对原始版耗时下降 86.7%。同题直接作答为 46.74 秒。各版本都答对，输出长度不同，这组计时反映多项改动的合计效果。</p>
      <p><strong>解题质量。</strong>早期 MMLU-Pro 56 题对照中，直接作答对 29 题，潜空间汇总对 27 题。凸 14 点程序搜索则按每臂 3,600 秒内已入档的最高分比较。原版 8 个完整配对为 6 胜 2 负，G4 与朴素直写的均分分别为 0.6802 和 0.4648。一次失败经修复补跑后，合计 9 对、6 胜 3 负，均分为 0.6606 和 0.4826。</p>
      <div className="gm-actions"><External href={q32}>q32 计时与复算</External><External href={repo + "/pull/13"}>56 题对照</External><External href={pairs}>凸 14 点配对与补跑记录</External></div>
      <p className="gm-muted">项目实现与实验回执需有相应仓库的读取权限。</p>
    </section>
  </div>;
}
