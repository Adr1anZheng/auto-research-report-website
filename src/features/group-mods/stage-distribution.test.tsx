// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import actualIndex from "../../../public/group-research/index.json";
import { GroupModContent } from "../../pages/GroupMods";
import { inferenceStageNames, stageMappingVersion } from "./stages";
import type { Bundle, GroupIndex } from "./types";

const index = actualIndex as unknown as GroupIndex;
const snapshot = index.snapshots.find(row => row.snapshotId === index.currentSnapshotId)!;
const frozen = import.meta.glob<string>("../../../public/group-research/versions/*/bundle.json", { eager: true, query: "?raw", import: "default" });
const raw = Object.entries(frozen).find(([path]) => path.endsWith(snapshot.bundlePath!))![1];
function fixture() {
  const data = JSON.parse(raw) as Bundle;
  const base = data.payload.mods[0];
  data.payload.stageMappingVersion = stageMappingVersion;
  data.payload.stages = inferenceStageNames;
  data.payload.mods = ["prefill", "decode"].map(stage => ({ ...base, id: "mod:fixture:" + stage, componentId: "fixture-" + stage,
    displayName: stage + " fixture", stages: [stage], stageMapping: { version: stageMappingVersion, status: "mapped", basis: "隔离测试的明确作用位置", unmappedReason: null, sourcePhases: [stage], sourceRefs: [] } }));
  return data;
}
function Location() { return <output data-testid="query">{useLocation().search}</output>; }
afterEach(cleanup);

describe("MOD donut stage filtering", () => {
  it("keeps slices, legend buttons, dropdown, URL and MOD cards in sync and toggles back to all", () => {
    const { container } = render(<MemoryRouter initialEntries={["/group-mods"]}><GroupModContent bundle={fixture()} index={index} /><Location /></MemoryRouter>);
    const cards = () => [...container.querySelectorAll(".gm-grid .gm-card")].map(card => card.textContent);
    const slice = (stage: string) => container.querySelector<SVGElement>(`.gm-stage-slice[data-stage="${stage}"]`)!;
    const legend = within(screen.getByRole("group", { name: "按推理环节筛选 MOD" }));
    const button = legend.getByRole("button", { name: /输入处理/ });
    expect(cards()).toHaveLength(2);
    fireEvent.click(slice("prefill"));
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toContain("prefill fixture");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(slice("prefill").getAttribute("aria-pressed")).toBe("true");
    expect(slice("prefill").getAttribute("stroke-width")).toBe("26");
    expect(slice("decode").getAttribute("opacity")).toBe("0.3");
    expect((screen.getByRole("combobox", { name: "推理环节" }) as HTMLSelectElement).value).toBe("prefill");
    expect(screen.getByTestId("query").textContent).toBe("?stage=prefill");
    fireEvent.click(button);
    expect(cards()).toHaveLength(2);
    expect(slice("prefill").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("query").textContent).toBe("");
    fireEvent.click(button);
    expect(cards()).toHaveLength(1);
    fireEvent.click(slice("prefill"));
    expect(cards()).toHaveLength(2);
    fireEvent.keyDown(slice("decode"), { key: "Enter" });
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toContain("decode fixture");
    fireEvent.keyDown(slice("decode"), { key: " " });
    expect(cards()).toHaveLength(2);
    expect(screen.getByText(/点击扇区或图例筛选，再次点击取消/)).toBeTruthy();
  });
});
