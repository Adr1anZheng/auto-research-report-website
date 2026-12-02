// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import DistributedParallelTopic from "./DistributedParallelTopic";
import { illustrativeStep } from "./DistributedParallelGuide";
import { DISTRIBUTED_PARALLEL_PROBLEMS as problems, DISTRIBUTED_PARALLEL_PATH as path } from "./distributed-parallel";
import { getAclGraphAnalysisStats, validateAclGraphProblems } from "./aclgraph-analysis";
import { resolveAclGraphSearch } from "./AclGraphTopic";

function page(search = "") { return render(<MemoryRouter initialEntries={[`${path}${search}`]}><DistributedParallelTopic /></MemoryRouter>); }
beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("distributed parallel topic", () => {
  it("validates source identities and distinguishes targeted reading from full-text claims", () => {
    expect(validateAclGraphProblems(problems)).toEqual([]);
    expect(getAclGraphAnalysisStats(problems)).toMatchObject({ problems: 4, papers: 4, prs: 3, fulltextPapers: 0 });
    const repair = problems.flatMap(p => p.prs).find(p => p.number === 23597)!;
    expect(repair.effectsAndLimits.resultSummary).toContain("没有独立性能结论");
    expect(problems.flatMap(p => p.papers).every(p => p.evidenceRefs.some(ref => ref.section.includes("2026-12-02")))).toBe(true);
  });
  it("shows teaching figures and gives keyboard navigation a real focus target", () => {
    page();
    expect(screen.getAllByRole("img")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "02 · 再看设备之间" }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "02 · 再看设备之间" }));
  });
  it("shows that a communication-bound two-card step can be slower and labels the assumptions", () => {
    page();
    fireEvent.change(screen.getByRole("combobox", { name: "教学计算场景" }), { target: { value: "decode" } });
    fireEvent.change(screen.getByRole("combobox", { name: "教学通信开销" }), { target: { value: "slow" } });
    expect(screen.getByRole("status").textContent).toContain("8.0 ms · 相对单卡 变慢");
    fireEvent.change(screen.getByRole("slider"), { target: { value: "100" } });
    expect(screen.getByRole("status").textContent).toContain("6.0 ms");
    expect(illustrativeStep(4, 2, 6, 1).total).toBe(6);
    expect(screen.getByText(/所有数字均为虚构/)).toBeTruthy();
  });
  it("filters, searches details, exposes empty results, and restores a filtered problem", () => {
    page("?view=analysis");
    fireEvent.click(screen.getByRole("button", { name: "仅看 PR (3)" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "VLLM_BATCH_INVARIANT" } });
    expect(document.querySelectorAll(".acl-summary-card")).toHaveLength(1);
    fireEvent.click(document.querySelector<HTMLButtonElement>(".acl-summary-card")!);
    expect(within(screen.getByRole("dialog")).getByText(/没有独立性能结论/)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "no-such-material-138" } });
    expect(screen.getByText("当前筛选条件下没有匹配的论文或 PR 卡片")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /布局与拓扑/ }));
    expect(screen.getByRole("heading", { name: problems[0].title })).toBeTruthy();
    expect(screen.getByRole("searchbox").getAttribute("value")).toBe("");
  });
  it("opens every stable card deep link with complete three-part details and original sources", () => {
    for (const problem of problems) for (const card of [...problem.papers, ...problem.prs]) {
      page(`?view=analysis&problem=p1&card=${card.id}`);
      const modal = within(screen.getByRole("dialog"));
      for (const name of ["1. 研究问题", "2. 优化方法", "3. 效果与边界"]) expect(modal.getByRole("heading", { name })).toBeTruthy();
      expect(modal.getAllByRole("link").some(link => link.getAttribute("href") === card.url)).toBe(true);
      const resolved = resolveAclGraphSearch(new URLSearchParams(`view=analysis&problem=p1&card=${card.id}`), problems);
      expect(resolved.problemId).toBe(problem.id);
      cleanup();
    }
  });
  it("normalizes invalid deep links and preserves campaign metadata", () => {
    const resolved = resolveAclGraphSearch(new URLSearchParams("view=analysis&problem=bad&card=bad&utm_source=test"), problems);
    expect(resolved.normalizedParams.toString()).toBe("utm_source=test&view=analysis");
    expect(resolved.needsNormalize).toBe(true);
  });
});
