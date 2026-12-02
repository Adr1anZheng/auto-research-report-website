import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import index from "../../public/word-reports/topics.json";
import material from "../../topics/slo-inference-execution/problems.json";
import TopicPages, { type TopicIndex } from "./TopicPages";
import { getAclGraphAnalysisStats, loadProblems } from "./aclgraph-analysis";

const id = "slo-inference-execution";
const path = "/topics/" + id;
function render(url: string) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/topics/:topicId?" element={<TopicPages index={index as unknown as TopicIndex} />} />
  </Routes></MemoryRouter>);
}

describe("SLO execution topic", () => {
  it("registers the guide and analysis after the established topics", () => {
    expect(index.topics.map(row => row.id).slice(0, 4)).toEqual([
      "aclgraph", "speculative-decoding", "distributed-inference-control-plane", id,
    ]);
    const stats = getAclGraphAnalysisStats(loadProblems([material]));
    expect(index.topics.find(row => row.id === id)?.counts).toMatchObject({
      total: stats.prs, byRepository: { vllm: stats.upstreamPrs, "vllm-ascend": stats.ascendPrs },
    });
    expect(render("/topics")).toContain(path + "?view=analysis");
    expect(render(path)).toContain("同一条请求的用户与设备时间线");
  });

  for (const problem of material) {
    for (const card of [...problem.papers, ...problem.prs]) {
      it("opens the evidence for " + card.id, () => {
        const html = render(path + "?view=analysis&problem=" + problem.id + "&card=" + card.id);
        expect(html).toContain('role="dialog"');
        expect(html).toContain(card.evidenceRefs[0].sourceUrl);
        expect(html).toContain("3. 效果与边界");
      });
    }
  }
});
