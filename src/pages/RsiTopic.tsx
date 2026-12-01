import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AclGraphAnalysis from "./AclGraphAnalysis";
import { findAclGraphCardById, type AclGraphProblem } from "./aclgraph-analysis";
import RsiGuide from "./RsiGuide";
import TopicDetailLayout from "./TopicDetailLayout";
import TopicDirectoryCard from "./TopicDirectoryCard";
import type { Topic } from "./TopicPages";
import { rsiAnalysisPath, rsiPath, rsiProblems, rsiRepositoryCounts, rsinferSource, rsiStats } from "./rsi-analysis";

const sections = [
  { id: "guide", label: "导引", search: "" },
  { id: "analysis", label: "专题剖析", search: "view=analysis" },
] as const;

const problemReferences: Readonly<Record<string, readonly [label: string, href: string][]>> = {
  diagnosis: [
    ["SEIS 的跨层改动", rsiAnalysisPath("inheritance", "seis")],
  ],
  "live-state": [
    ["RSInfer 单元架构", `${rsinferSource}/README_zh.md#核心思路与系统架构`],
    ["状态兼容与迁移规格", `${rsinferSource}/doc/specs/state-changes.md`],
    ["EPLB 映射失配的修复与复测", `${rsinferSource}/doc/framework-bugs/2026-11-16-eplb-model-reload-resets-maps-without-restoring-weights.md`],
  ],
  "distributed-update": [
    ["RSInfer 变更协议", `${rsinferSource}/doc/specs/change.md`],
    ["TLA+ 验证范围及实现回放", `${rsinferSource}/tests/framework/formal/README.md`],
  ],
  acceptance: [
    ["SEIS 的开发检查与事后验证", rsiAnalysisPath("inheritance", "seis")],
    ["EngineTailor 的独立验收", rsiAnalysisPath("inheritance", "enginetailor")],
  ],
  inheritance: [
    ["RSInfer 的目标分支策略", `${rsinferSource}/README.md#develop--evolve-a-tree-of-rsi-branches`],
  ],
};

const overview = {
  title: "推理引擎怎样形成可持续优化的闭环",
  scope: "以大模型推理服务的代码、配置与执行状态为范围，跟踪从定位瓶颈、修改内核或调度、验证和部署，到跨轮继承与迁移的过程。",
  problemReferences(problem: AclGraphProblem) {
    return <div className="rsi-problem-references">
      {(problemReferences[problem.id] ?? []).map(([label, href]) => href.startsWith(rsiPath)
        ? <Link key={href} to={href}>{label}</Link>
        : <a key={href} href={href} target="_blank" rel="noreferrer">{label} ↗</a>)}
    </div>;
  },
};

export function RsiTopicCard({ topic }: { topic: Topic }) {
  return <TopicDirectoryCard
    title={topic.title}
    description={topic.description}
    path={rsiPath}
    summary={`${rsiStats.problems} 个问题 · ${rsiStats.prs} 条工程 PR`}
    detail={`${rsiStats.papers} 篇论文 · ${rsiStats.fulltextPapers} 篇全文精读`}
    repositories={rsiRepositoryCounts}
    repositoryLabels={{ "open-agent-infra/RSInfer": "RSInfer", "sgl-project/sglang": "SGLang" }}
    sections={sections}
  />;
}

export default function RsiTopic({ topic }: { topic: Topic }) {
  const [query] = useSearchParams();
  const section = query.get("view") === "analysis" ? "analysis" : "guide";
  const hasTarget = section === "analysis" && Boolean(
    rsiProblems.some(problem => problem.id === query.get("problem"))
    || findAclGraphCardById(query.get("card") ?? "", rsiProblems),
  );

  useEffect(() => {
    if (!hasTarget) window.scrollTo(0, 0);
  }, [section, hasTarget]);

  return <TopicDetailLayout
    title={topic.title}
    subtitle={topic.description}
    sections={sections.map(({ id, label, search }) => ({
      label,
      to: { pathname: rsiPath, search },
      current: section === id ? "page" : undefined,
    }))}
  >
    {section === "guide" ? <RsiGuide /> : <AclGraphAnalysis problems={rsiProblems} overview={overview} />}
  </TopicDetailLayout>;
}
