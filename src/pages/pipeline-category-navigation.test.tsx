// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PipelineReorderingTopic from "./PipelineReorderingTopic";
import { PIPELINE_PATH } from "./pipeline-reordering";

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="当前地址">{location.pathname + location.search}</output>;
}
function show(search: string) {
  return render(<MemoryRouter initialEntries={[PIPELINE_PATH + search]}>
    <PipelineReorderingTopic /><LocationProbe />
  </MemoryRouter>);
}
beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("pipeline guide and analysis category navigation", () => {
  it("opens comparison links without dismissing on the opening click, and still closes on an outside gesture", () => {
    const { container } = show("?view=analysis&category=cross-device");
    fireEvent.click(container.querySelector(".pipeline-comparison summary")!);
    const link = within(container.querySelector(".pipeline-comparison") as HTMLElement).getByRole("link", { name: "Revisiting Pipeline Parallelism for LLM Serving" });
    expect(link.getAttribute("href")).toContain("category=cross-device");
    fireEvent.click(link);
    const dialog = screen.getByRole("dialog");
    const backdrop = dialog.parentElement!;
    fireEvent.click(backdrop);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.pointerDown(dialog);
    fireEvent.click(backdrop);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(screen.queryByRole("dialog")).toBeNull();
  });


  it("updates the stage teaching model and reads the new paper in the corresponding category", () => {
    const { container } = show("?category=cross-device");
    const results = () => container.querySelector(".pipeline-stage-results")!.textContent;
    expect(results()).toContain("流水完成18");
    fireEvent.click(screen.getByRole("button", { name: "中间阶段较慢" }));
    expect(results()).toContain("流水完成30");
    fireEvent.change(screen.getByRole("slider", { name: "独立微批数" }), { target: { value: "1" } });
    expect(results()).toContain("流水完成12");
    expect(results()).toContain("逐微批串行完成12");
    fireEvent.click(screen.getByRole("link", { name: "专题剖析" }));
    expect(container.querySelectorAll("[data-card-id]")).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: /论文 CCF-A.*Revisiting Pipeline Parallelism/ }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("SGLang 0.4.1");
    expect(dialog.textContent).toContain("恶化 15%");
    fireEvent.click(within(dialog).getByRole("button", { name: "本分类" }));
    expect(dialog.textContent).toContain("本分类 · 第 7 / 7 张");
  });


  it("keeps the selected category across views and resets material filters on a category change", () => {
    const { container } = show("?category=compute-communication");
    expect(screen.getByRole("heading", { name: "计算与通信流水" })).toBeTruthy();
    expect(screen.getByRole("slider", { name: "每个微批的通信耗时" })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "专题剖析" }));
    expect(screen.getByRole("heading", { name: "计算与通信流水：问题与进展" })).toBeTruthy();
    expect(container.querySelectorAll("[data-card-id]")).toHaveLength(2);
    fireEvent.change(screen.getByRole("searchbox", { name: "筛选论文或 PR 卡片" }), { target: { value: "no-material-matches-this" } });
    expect(screen.getByText("当前筛选条件下没有匹配的论文或 PR 卡片")).toBeTruthy();

    const categories = screen.getByRole("navigation", { name: "流水线优化分类" });
    fireEvent.click(within(categories).getByRole("link", { name: /^设备内算子流水/ }));
    expect(screen.getByRole("heading", { name: "设备内算子流水：问题与进展" })).toBeTruthy();
    expect((screen.getByRole("searchbox", { name: "筛选论文或 PR 卡片" }) as HTMLInputElement).value).toBe("");
    expect(container.querySelectorAll("[data-card-id]")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "仅看论文 (1)" }));
    expect(container.querySelectorAll("[data-card-id]")).toHaveLength(1);

    fireEvent.click(screen.getByRole("link", { name: "导引" }));
    expect(screen.getByRole("heading", { name: "设备内算子流水" })).toBeTruthy();
    expect(screen.getByRole("figure", { name: "算子数据依赖与共享设备资源示意" })).toBeTruthy();
    expect(screen.getByLabelText("当前地址").textContent).toBe(PIPELINE_PATH + "?category=operator");
  });

  it("opens an old card URL in its actual category and preserves the original modal", () => {
    show("?view=analysis&category=operator&problem=host-device&card=pr-vllm-66052");
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("逐步保留元数据");
    expect(within(dialog).queryByRole("button", { name: "全专题" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "本分类" }));
    expect(dialog.textContent).toContain("本分类 · 第 2 / 2 张");
    expect(screen.getByRole("heading", { name: "主机与设备流水：问题与进展" })).toBeTruthy();
    const url = screen.getByLabelText("当前地址").textContent ?? "";
    expect(url).toContain("problem=host-buffer");
    expect(url).toContain("category=host-device");
    expect(url).toContain("card=pr-vllm-66052");
  });
});
