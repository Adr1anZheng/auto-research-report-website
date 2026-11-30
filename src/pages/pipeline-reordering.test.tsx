import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import TopicPages from "./TopicPages";
import PipelineReorderingTopic from "./PipelineReorderingTopic";
import {
  PIPELINE_PATH, PIPELINE_PROBLEMS, PIPELINE_CATEGORIES, buildPipelineSchedule, pipelineCategoryHref, pipelineStats, resolvePipelineSearch,
} from "./pipeline-reordering";
import { validateAclGraphProblems } from "./aclgraph-analysis";
import { computeCommandSearchResults } from "../shell/CommandSearchModal";

const render = (path: string) => renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><PipelineReorderingTopic /></MemoryRouter>);

describe("pipeline schedule teaching model", () => {
  it.each([
    [4, 3, 0, 14, 11],
    [3, 6, 0, 18, 15],
    [4, 3, 5, 14, 16],
  ])("accounts for completion time and overlap slowdown (%s,%s,%s)", (c, m, penalty, serialTotal, overlapTotal) => {
    expect(buildPipelineSchedule(c, m, false).total).toBe(serialTotal);
    expect(buildPipelineSchedule(c, m, true, penalty).total).toBe(overlapTotal);
  });

  it("preserves each batch dependency and serializes each resource across the slider range", () => {
    for (const compute of [3, 4]) for (let comm = 1; comm <= 8; comm++) for (const overlap of [false, true]) for (const penalty of [0, 5]) {
      const { tasks, total } = buildPipelineSchedule(compute, comm, overlap, penalty);
      const [a, ca, b, cb] = tasks;
      expect(ca.start).toBeGreaterThanOrEqual(a.end);
      expect(cb.start).toBeGreaterThanOrEqual(b.end);
      expect(b.start).toBeGreaterThanOrEqual(a.end);
      expect(cb.start).toBeGreaterThanOrEqual(ca.end);
      expect(total).toBe(Math.max(...tasks.map(t => t.end)));
      expect(tasks.every(t => t.end > t.start)).toBe(true);
      expect(ca.end - ca.start).toBe(comm);
      expect(cb.end - cb.start).toBe(comm);
    }
  });

  it.each([[0, 2, 0], [2, -1, 0], [2, 3, -1], [Infinity, 3, 0]])("rejects invalid durations", (compute, comm, penalty) => {
    expect(() => buildPipelineSchedule(compute, comm, true, penalty)).toThrow(RangeError);
  });
});

describe("pipeline evidence and navigation", () => {
  it("partitions the existing problems and materials into the same four guide and analysis categories", () => {
    expect(PIPELINE_CATEGORIES).toHaveLength(4);
    const assigned = PIPELINE_CATEGORIES.flatMap(category => category.problemIds);
    expect([...assigned].sort()).toEqual(PIPELINE_PROBLEMS.map(problem => problem.id).sort());
    let cardCount = 0;
    for (const category of PIPELINE_CATEGORIES) {
      const guide = render(pipelineCategoryHref(category.id, "guide"));
      const analysis = render(pipelineCategoryHref(category.id, "analysis"));
      expect(guide).toContain('aria-label="' + category.title + '导引"');
      expect(analysis).toContain(category.title + "：问题与进展");
      for (const problem of PIPELINE_PROBLEMS) {
        expect(analysis.includes('id="problem-' + problem.id + '"')).toBe(category.problemIds.includes(problem.id));
      }
      for (const view of [guide, analysis]) {
        expect(view).toContain('href="' + pipelineCategoryHref(category.id, "guide").replaceAll("&", "&amp;") + '"');
        expect(view).toContain('href="' + pipelineCategoryHref(category.id, "analysis").replaceAll("&", "&amp;") + '"');
      }
      cardCount += (analysis.match(/data-card-id=/g) ?? []).length;
    }
    expect(cardCount).toBe(pipelineStats.totalCards);
    expect(render(pipelineCategoryHref("cross-device", "guide"))).toContain("微批数和慢阶段怎样影响流水空泡");
    expect(render(pipelineCategoryHref("compute-communication", "guide"))).toContain("教学模型");
  });

  it("lets a valid card or problem determine its category, and rejects an unknown category", () => {
    const card = resolvePipelineSearch(new URLSearchParams("category=operator&card=pr-vllm-66052"));
    expect(card.category.id).toBe("host-device");
    expect(card.params.get("category")).toBe("host-device");
    expect(card.params.get("problem")).toBe("host-buffer");
    const problem = resolvePipelineSearch(new URLSearchParams("category=operator&problem=microbatch"));
    expect(problem.category.id).toBe("compute-communication");
    const unknown = resolvePipelineSearch(new URLSearchParams("view=analysis&category=unknown"));
    expect(unknown.category.id).toBe("host-device");
    expect(unknown.params.toString()).toBe("view=analysis");
  });


  it("keeps evidence identities and valid problem-to-material relationships", () => {
    expect(validateAclGraphProblems(PIPELINE_PROBLEMS)).toEqual([]);
    const cards = PIPELINE_PROBLEMS.flatMap(p => [...p.papers, ...p.prs]);
    expect(cards.map(card => card.id).sort()).toEqual([
      "paper-agrawal2024sarathi", "paper-hwang2026pipeline",
      "paper-zhu2025nanoflow", "paper-chen2025opara", "paper-hong2026flashoverlap", "paper-zuo2025cloudmatrix384",
      "pr-vllm-64145", "pr-vllm-66052", "pr-vllm-63483", "pr-vllm-66465",
      "pr-vllm-ascend-19716", "pr-vllm-ascend-19909", "pr-vllm-ascend-22200", "pr-vllm-ascend-20242",
    ].sort());
    for (const problem of PIPELINE_PROBLEMS) {
      const ownIds = [...problem.papers, ...problem.prs].map(card => card.id);
      expect(problem.relations.length).toBeGreaterThan(0);
      for (const relation of problem.relations) {
        expect(relation.summary.trim()).not.toBe("");
        expect(relation.cardIds.every(id => ownIds.includes(id))).toBe(true);
      }
    }
    expect(pipelineStats.totalCards).toBe(cards.length);
  });

  it("opens a card in its actual problem and drops unrelated or invalid query values", () => {
    const resolved = resolvePipelineSearch(new URLSearchParams("problem=distributed&card=pr-vllm-64145&debug=1&utm_source=review"));
    expect(resolved.section).toBe("analysis");
    expect(resolved.params.get("problem")).toBe("host-device");
    expect(resolved.params.get("card")).toBe("pr-vllm-64145");
    expect(resolved.params.get("debug")).toBeNull();
    expect(resolved.params.get("utm_source")).toBe("review");
    expect(resolvePipelineSearch(new URLSearchParams("view=unknown&problem=unknown&card=unknown")).params.toString()).toBe("");
  });

  it("retains old card links when a concrete fixed problem is separated from host scheduling", () => {
    const resolved = resolvePipelineSearch(new URLSearchParams("view=analysis&problem=host-device&card=pr-vllm-66052"));
    expect(resolved.params.get("problem")).toBe("host-buffer");
    expect(resolved.params.get("card")).toBe("pr-vllm-66052");
    const html = render(PIPELINE_PATH + "?" + resolved.params.toString());
    expect(html).toContain('role="dialog"');
    expect(html).toContain("逐步保留元数据");
    expect(html).toContain("暂无明确新增研究机会");
  });

  it("shows achieved progress and an honest opportunity state without a novelty gate", () => {
    const html = render(PIPELINE_PATH + "?view=analysis");
    expect(html).toContain("专题范围");
    expect(html).toContain("不设固定数量");
    expect(html).toContain("背景与场景");
    expect(html).toContain("现有工作与进展");
    expect(html).toContain("研究机会");
    expect(html).toContain("工程问题 · 已有合入修复");
    expect(html).toContain("暂无明确新增研究机会");
    expect(html).toContain("材料对应关系");
    const evidence = render(PIPELINE_PATH + "?view=analysis&card=pr-vllm-ascend-19716");
    expect(evidence).toContain("冻结综述摘要（非原始 PR 的逐字引文）");
    expect(html).not.toContain("现有工作局限</h3>");
    expect(html).not.toContain("研究机会（Research Gap）");
    for (const category of PIPELINE_CATEGORIES) {
      const categoryHtml = render(pipelineCategoryHref(category.id, "analysis"));
      for (const problem of PIPELINE_PROBLEMS.filter(p => category.problemIds.includes(p.id))) {
        for (const relation of problem.relations) for (const id of relation.cardIds) {
          expect(categoryHtml).toContain("problem=" + problem.id + "&amp;card=" + id);
        }
      }
    }
  });

  it("serves the static topic even when the generated topic index is unavailable", () => {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={[PIPELINE_PATH]}><Routes><Route path="/topics/:topicId" element={<TopicPages error="index unavailable" />} /></Routes></MemoryRouter>);
    expect(html).toContain("流水线重排专题分区");
    expect(html).toContain("主机准备与设备执行跨轮交叠示意");
    expect(html).not.toContain("暂无可用的专题索引");
  });

  it("uses the shared analysis and modal on this topic's deep links", () => {
    const html = render(PIPELINE_PATH + "?view=analysis&card=pr-vllm-64145&problem=host-device");
    expect(html).toContain('data-testid="pipeline-reordering-analysis"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain("async-scheduling-depth");
    expect(html).toContain("https://github.com/vllm-project/vllm/pull/64145");
    expect(html).not.toContain("剥离伪 Gap");
    expect(html).not.toContain("稍后将展示 6 大核心问题");
  });

  it.each(["DBO", "Sarathi-Serve", "Revisiting Pipeline Parallelism", "流水空泡"])("finds the topic through global search for %s", query => {
    const matches = computeCommandSearchResults({
      query, category: "topic", topics: [{ id: "aclgraph", title: "ACL Graph", description: "" }],
      days: [], deduplicatedPRs: [], mods: [], aclProblems: [],
    });
    expect(matches.some(m => m.to === PIPELINE_PATH)).toBe(true);
  });
});
