import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import TopicDetailLayout from "./TopicDetailLayout";
import TopicDirectoryCard from "./TopicDirectoryCard";
import AclGraphAnalysis from "./AclGraphAnalysis";
import { formatRepositoryLabel, type AclGraphProblem } from "./aclgraph-analysis";
import PipelineReorderingGuide from "./PipelineReorderingGuide";
import {
  PIPELINE_DESCRIPTION, PIPELINE_PATH, PIPELINE_PROBLEMS, PIPELINE_PROVENANCE, PIPELINE_SCOPE,
  PIPELINE_TITLE, PIPELINE_UPDATED_AT, pipelineSections, pipelineStats, resolvePipelineSearch,
} from "./pipeline-reordering";
import "./pipeline-reordering.css";

export function PipelineReorderingTopicCard() {
  return <TopicDirectoryCard
    title={PIPELINE_TITLE}
    description={PIPELINE_DESCRIPTION}
    path={PIPELINE_PATH}
    status="技术专题 · 首版雏形"
    summary={pipelineStats.problems + " 个问题 · " + pipelineStats.prs + " 条工程 PR"}
    detail={pipelineStats.papers + " 篇论文 · 主机衔接、微批重叠、资源争用、多卡一致性"}
    repositories={{ vllm: pipelineStats.upstreamPrs, "vllm-ascend": pipelineStats.ascendPrs }}
    sections={pipelineSections}
  />;
}

function PipelineProblemRelations({ problem }: { problem: AclGraphProblem }) {
  const entry = PIPELINE_PROBLEMS.find(row => row.id === problem.id);
  if (!entry?.relations.length) return null;
  const cards = [...problem.papers, ...problem.prs];
  return <aside className="pipeline-material-relations" aria-label={problem.shortTitle + "材料对应关系"}>
    <h3>材料对应关系 <span>本页归纳</span></h3>
    <ul>{entry.relations.map((relation, index) => <li key={index}>
      <div className="pipeline-relation-links">{relation.cardIds.map(id => {
        const card = cards.find(item => item.id === id);
        return card ? <Link key={id} to={PIPELINE_PATH + "?view=analysis&problem=" + problem.id + "&card=" + id}>
          {card.kind === "paper" ? card.title : formatRepositoryLabel(card.repository) + " #" + card.number}
        </Link> : null;
      })}</div>
      <p>{relation.summary}</p>
    </li>)}</ul>
  </aside>;
}

export default function PipelineReorderingTopic() {
  const [query, setQuery] = useSearchParams();
  const { section, params, needsNormalize, hasTarget } = resolvePipelineSearch(query);
  useEffect(() => {
    if (needsNormalize) setQuery(params, { replace: true });
  }, [needsNormalize, params, setQuery]);
  useEffect(() => {
    if (!hasTarget && typeof window !== "undefined") window.scrollTo(0, 0);
  }, [section, hasTarget]);

  return <TopicDetailLayout
    title={PIPELINE_TITLE}
    subtitle="首版雏形 · 从主机与设备衔接，到微批计算、通信与多卡依赖"
    className="pipeline-topic"
    navLabel="流水线重排专题分区"
    sections={pipelineSections.map(({ id, label, search }) => ({
      label, to: { pathname: PIPELINE_PATH, search }, current: section === id ? "page" : undefined,
    }))}
  >
    {section === "guide" ? <PipelineReorderingGuide /> : <>
      <section className="pipeline-scope-note" aria-label="专题范围与材料口径">
        <strong>专题范围</strong><p>{PIPELINE_SCOPE.summary}</p>
        <p>{PIPELINE_SCOPE.selection}</p>
        <details><summary>材料范围与核对口径</summary><p>{PIPELINE_PROVENANCE.note}</p><p>{PIPELINE_SCOPE.boundary}</p><p>内容调整：{PIPELINE_UPDATED_AT}。材料状态与指标条件以详情中的来源记录为准。</p></details>
      </section>
      <AclGraphAnalysis
        problems={PIPELINE_PROBLEMS}
        heading="说明具体问题、已有进展和可继续开展的工作"
        eyebrow="PIPELINE REORDERING · 问题与进展"
        testId="pipeline-reordering-analysis"
        problemLabels={{
          background: "背景与场景", progress: "现有工作与进展", opportunity: "研究机会",
          count: "个问题", navigation: "问题导航", papers: "学术论文",
          empty: "当前尚未收录材料。问题、论文和 PR 按相关性补充，不设固定数量。",
        }}
        renderProblemFooter={problem => <PipelineProblemRelations problem={problem} />}
      />
    </>}
  </TopicDetailLayout>;
}
