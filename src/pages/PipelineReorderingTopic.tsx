import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import TopicDetailLayout from "./TopicDetailLayout";
import TopicDirectoryCard from "./TopicDirectoryCard";
import AclGraphAnalysis from "./AclGraphAnalysis";
import { formatRepositoryLabel, type AclGraphProblem } from "./aclgraph-analysis";
import PipelineReorderingGuide from "./PipelineReorderingGuide";
import { PipelineMethodComparison, PipelineReadingPagination } from "./PipelineReorderingReading";
import {
  PIPELINE_DESCRIPTION, PIPELINE_PATH, PIPELINE_PROBLEMS, PIPELINE_PROVENANCE, PIPELINE_SCOPE,
  PIPELINE_TITLE, PIPELINE_UPDATED_AT, PIPELINE_CATEGORIES, getPipelineCategoryProblems,
  pipelineCategoryHref, pipelineCardHref, pipelineSections, pipelineStats, resolvePipelineSearch, type PipelineCategory,
} from "./pipeline-reordering";
import "./pipeline-reordering.css";

export function PipelineReorderingTopicCard() {
  return <TopicDirectoryCard
    title={PIPELINE_TITLE}
    description={PIPELINE_DESCRIPTION}
    path={PIPELINE_PATH}
    status="技术专题 · 持续整理"
    summary={PIPELINE_CATEGORIES.length + " 类优化 · " + pipelineStats.problems + " 个问题"}
    detail={pipelineStats.papers + " 篇论文 · " + pipelineStats.prs + " 条 PR · 四类导引与剖析"}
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
        return card ? <Link key={id} to={pipelineCardHref(problem.id, id)}>
          {card.kind === "paper" ? card.title : formatRepositoryLabel(card.repository) + " #" + card.number}
        </Link> : null;
      })}</div>
      <p>{relation.summary}</p>
    </li>)}</ul>
  </aside>;
}

function PipelineCategoryNavigation({ category, section }: { category: PipelineCategory; section: "guide" | "analysis" }) {
  return <section className="pipeline-categories" aria-labelledby="pipeline-categories-title">
    <header className="pipeline-section-heading">
      <div><p className="pipeline-eyebrow">流水线优化分类</p><h2 id="pipeline-categories-title">从优化位置进入，导引与剖析对应阅读</h2></div>
      <p className="pipeline-category-total">{PIPELINE_CATEGORIES.length} 类 · {pipelineStats.problems} 个问题 · {pipelineStats.papers} 篇论文 · {pipelineStats.prs} 条 PR</p>
    </header>
    <p className="pipeline-category-context">重排通过调整执行时机减少等待。这里按执行范围组织四类内容；同一工作可能涉及多类，按当前讨论的问题归入对应分类。</p>
    <nav className="pipeline-category-grid" aria-label="流水线优化分类">
      {PIPELINE_CATEGORIES.map(item => {
        const problems = getPipelineCategoryProblems(item);
        const count = problems.reduce((total, problem) => total + problem.papers.length + problem.prs.length, 0);
        return <Link key={item.id} to={pipelineCategoryHref(item.id, section)}
          className="pipeline-category-card" aria-current={item.id === category.id ? "page" : undefined}>
          <strong>{item.title}</strong><span>{item.summary}</span>
          <small>{problems.length} 个问题 · {count} 张材料卡片</small>
        </Link>;
      })}
    </nav>
    <p className="pipeline-category-context">缓冲区寿命、同步与通信顺序贯穿各类，在对应问题中说明触发条件和正确性约束。</p>
  </section>;
}

export default function PipelineReorderingTopic() {
  const [query, setQuery] = useSearchParams();
  const { section, category, params, needsNormalize, hasTarget } = resolvePipelineSearch(query);
  const categoryProblems = useMemo(() => getPipelineCategoryProblems(category), [category]);
  useEffect(() => {
    if (needsNormalize) setQuery(params, { replace: true });
  }, [needsNormalize, params, setQuery]);
  useEffect(() => {
    if (!hasTarget && typeof window !== "undefined") window.scrollTo(0, 0);
  }, [section, category.id, hasTarget]);

  return <TopicDetailLayout
    title={PIPELINE_TITLE}
    subtitle="主机与设备 · 计算与通信 · 设备内算子 · 跨设备与跨阶段"
    className="pipeline-topic"
    navLabel="流水线重排专题分区"
    sections={pipelineSections.map(({ id, label }) => ({
      label, to: pipelineCategoryHref(category.id, id), current: section === id ? "page" : undefined,
    }))}
  >
    <PipelineCategoryNavigation category={category} section={section} />
    {section === "guide" ? <PipelineReorderingGuide key={category.id} category={category} /> : <>
      <section className="pipeline-scope-note" aria-label="专题范围与材料口径">
        <strong>本类材料范围</strong><p>{category.coverage}</p>
        <details><summary>专题范围</summary><p>{PIPELINE_SCOPE.summary}</p><p>{PIPELINE_SCOPE.selection}</p></details>
        <details><summary>材料范围与核对口径</summary><p>{PIPELINE_PROVENANCE.note}</p><p>{PIPELINE_SCOPE.boundary}</p><p>内容调整：{PIPELINE_UPDATED_AT}。材料状态与指标条件以详情中的来源记录为准。</p></details>
      </section>
      <PipelineMethodComparison category={category} />
      <AclGraphAnalysis
        key={category.id}
        problems={categoryProblems}
        heading={category.title + "：问题与进展"}
        eyebrow="PIPELINE REORDERING · 本类剖析"
        testId="pipeline-reordering-analysis"
        globalScopeLabel="本分类"
        problemLabels={{
          background: "背景与场景", progress: "现有工作与进展", opportunity: "研究机会",
          count: "个问题", navigation: "本类问题导航", papers: "学术论文",
          empty: "当前尚未收录材料。问题、论文和 PR 按相关性补充，不设固定数量。",
        }}
        renderProblemFooter={problem => <PipelineProblemRelations problem={problem} />}
      />
    </>}
    <PipelineReadingPagination category={category} section={section} />
  </TopicDetailLayout>;
}
