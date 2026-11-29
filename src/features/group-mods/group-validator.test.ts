import { describe, expect, it, vi } from "vitest";
import index from "../../../public/group-research/index.json";

const row=index.snapshots.find(s=>s.snapshotId===index.currentSnapshotId)!;
const frozen=import.meta.glob<string>("../../../public/group-research/versions/*/bundle.json",{eager:true,query:"?raw",import:"default"});
const bundle=JSON.parse(Object.entries(frozen).find(([path])=>path.endsWith(row.bundlePath!))![1]);
describe("strict-script-policy MOD validation", () => {
  it("imports and validates without runtime Function compilation, retaining schema rejection", async () => {
    const forbidden=vi.fn(() => { throw new Error("Runtime code generation is forbidden"); });
    vi.stubGlobal("Function",forbidden);
    try {
      const { default: validate } = await import("virtual:group-research-validator");
      expect(validate(bundle)).toBe(true);
      const malformed=structuredClone(bundle); malformed.payload.mods[0].eligibility.decision="invented";
      expect(validate(malformed)).toBe(false);
      const missing=structuredClone(bundle); delete missing.payload.sourceSnapshots;
      expect(validate(missing)).toBe(false);
      expect(forbidden).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });
});
