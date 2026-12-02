import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import topicIndex from "../../public/word-reports/topics.json";
import { filterAclGraphProblems } from "./AclGraphAnalysis";
import { getAclGraphCardEntries, validateAclGraphProblems } from "./aclgraph-analysis";
import { rsiAnalysisPath, rsiPath, rsiProblems, rsiRepositoryCounts, rsiStats } from "./rsi-analysis";
import TopicPages, { type TopicIndex } from "./TopicPages";

const index = topicIndex as unknown as TopicIndex;

function renderRoute(path: string) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/topics/:topicId?" element={<TopicPages index={index} />} /></Routes>
  </MemoryRouter>);
}

describe("RSI technical topic", () => {
  it("publishes unique evidence with source links and matching directory counts", () => {
    expect(validateAclGraphProblems(rsiProblems)).toEqual([]);
    const entries = getAclGraphCardEntries(rsiProblems);
    expect(entries.every(({ card }) => card.evidenceRefs.every(({ sourceUrl }) => sourceUrl))).toBe(true);
    expect(index.topics.find(({ id }) => id === "rsi")?.counts).toEqual({
      total: rsiStats.prs,
      byRepository: rsiRepositoryCounts,
    });
    const directory = renderRoute("/topics");
    expect(directory).toContain(`href="${rsiPath}"`);
    expect(directory).toContain(`href="${rsiAnalysisPath()}"`);
  });

  it("links the guide to the SEIS paper and preserves problem and card deep links", () => {
    const guide = renderRoute(rsiPath);
    expect(guide).toContain("RSInfer 如何在引擎运行时换代码");
    expect(guide).toContain("problem=inheritance&amp;card=seis");
    const analysis = renderRoute(rsiAnalysisPath("live-state"));
    expect(analysis).toContain('id="problem-live-state"');
    expect(analysis).toContain("现有工作与进展");
    const paper = renderRoute(rsiAnalysisPath("inheritance", "seis"));
    expect(paper).toContain('role="dialog"');
    expect(paper).toContain("https://arxiv.org/pdf/2610.04646v1");
    const pr = renderRoute(rsiAnalysisPath("live-state", "rsinfer-5"));
    expect(pr).toContain("已合入 2026-11-30");
    expect(pr).toContain("https://github.com/open-agent-infra/RSInfer/pull/5");
  });

  it("filters across the topic using its actual PR status and method keywords", () => {
    const prs = filterAclGraphProblems(rsiProblems, "pr", "已合入 Mooncake", true).flatMap(row => row.prs);
    expect(prs.map(card => card.id)).toEqual(["rsinfer-5"]);
    const papers = filterAclGraphProblems(rsiProblems, "paper", "prompt lookup", true).flatMap(row => row.papers);
    expect(papers.map(card => card.id)).toEqual(["seis"]);
  });

  it("links the guide to each kernel problem and resolves native-device and merged-PR evidence", () => {
    const guide = renderRoute(rsiPath);
    for (const [problem, card] of [
      ["kernel-search", "kernelfoundry"], ["kernel-evaluation", "atrex"],
      ["kernel-integration", "kernel-smith"], ["kernel-portability", "ascendoptimizer"],
    ]) {
      expect(guide).toContain(`problem=${problem}&amp;card=${card}`);
    }
    const ascend = renderRoute(rsiAnalysisPath("kernel-portability", "ascendoptimizer"));
    expect(ascend).toContain("Ascend 910B2");
    expect(ascend).toContain("101 个算子");
    const kernelPr = renderRoute(rsiAnalysisPath("kernel-integration", "sglang-20778"));
    expect(kernelPr).toContain("已合入 2026-03-22");
    expect(kernelPr).toContain("4.78×");
    expect(kernelPr).toContain("1.75%");
  });
});
