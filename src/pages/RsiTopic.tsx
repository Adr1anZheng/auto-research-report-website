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
    ["从热点找到候选内核", rsiAnalysisPath("kernel-search")],
    ["Atrex 如何从生产轨迹选取形状", rsiAnalysisPath("kernel-evaluation", "atrex")],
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
  "kernel-search": [
    ["KernelBench 任务与参考实现", rsiAnalysisPath("diagnosis", "kernelbench")],
    ["Kevin 多轮强化学习", "https://arxiv.org/abs/2507.11948"],
    ["KernelAgent 的硬件剖析反馈", "https://pytorch.org/blog/kernelagent-hardware-guided-gpu-kernel-optimization-via-multi-agent-orchestration/"],
  ],
  "kernel-evaluation": [
    ["AI CUDA Engineer 初版的候选与评测档案", "https://huggingface.co/datasets/SakanaAI/AI-CUDA-Engineer-Archive"],
    ["引擎级独立验收", rsiAnalysisPath("acceptance")],
  ],
  "kernel-integration": [
    ["RSInfer 如何委托并集成 AKA 候选", `${rsinferSource}/.claude/skills/optimize-kernels-with-aka/SKILL.md`],
    ["SWE-GPU-Bench 的仓库级补丁验证", "https://arxiv.org/abs/2611.41278"],
  ],
  "kernel-portability": [
    ["Kernel-Smith 的 NVIDIA 与 MetaX 评测", rsiAnalysisPath("kernel-integration", "kernel-smith")],
    ["GEAK 当前的单算子和整引擎工作流", "https://rocm.docs.amd.com/projects/geak/en/latest/what-is-geak.html"],
  ],
};

const analysisCopy = {
  eyebrow: "",
  title: "推理引擎怎样形成可持续优化的闭环",
  scope: "专题从线上瓶颈、状态更新、服务验收与继承讲到算子生成、独立评测、引擎回接及跨 GPU 和 NPU 的优化。证据保留各自的版本、设备和测量口径。",
  background: "背景与场景",
  progress: "现有工作与进展",
  opportunity: "研究机会",
};

function renderProblemReferences(problem: AclGraphProblem) {
  return <div className="rsi-problem-references">
    {(problemReferences[problem.id] ?? []).map(([label, href]) => href.startsWith(rsiPath)
      ? <Link key={href} to={href}>{label}</Link>
      : <a key={href} href={href} target="_blank" rel="noreferrer">{label} ↗</a>)}
  </div>;
}

export function RsiTopicCard({ topic }: { topic: Topic }) {
  return <TopicDirectoryCard
    title={topic.title}
    description={topic.description}
    path={rsiPath}
    summary={`${rsiStats.problems} 个问题 · ${rsiStats.prs} 条工程 PR`}
    detail={`${rsiStats.papers} 篇论文 · ${rsiStats.fulltextPapers} 篇全文精读`}
    repositories={rsiRepositoryCounts}
    repositoryLabels={{
      "open-agent-infra/RSInfer": "RSInfer",
      "sgl-project/sglang": "SGLang",
      "InternLM/lmdeploy": "LMDeploy",
      "flashinfer-ai/flashinfer": "FlashInfer",
    }}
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
    {section === "guide" ? <RsiGuide /> : <AclGraphAnalysis
      problems={rsiProblems}
      copy={analysisCopy}
      problemLabels={{ empty: "暂无专题剖析内容。" }}
      renderProblemFooter={renderProblemReferences}
      testId="rsi-analysis"
      generalTopic
    />}
  </TopicDetailLayout>;
}
