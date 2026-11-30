import { describe, expect, it } from "vitest";
import { researchPath, safeResearchContext, siteLoginReturn } from "./workbench-navigation";
describe("safe management return context", () => {
  it("keeps only opaque study/report identities", () => {
    expect(researchPath("?study=s1&job=j1&token=discard")).toBe("/research?study=s1&job=j1");
    expect(safeResearchContext({ path: "/research?study=s1&job=j1", scrollY: 600 })).toEqual({ path: "/research?study=s1&job=j1", scrollY: 600 });
  });
  it("rejects external, malformed or ambiguous return targets", () => {
    for (const path of ["https://other.org", "//other.org", "/research/admin", "/research?study=s1&study=s2", "/research?study=../private", "/research?job=j1", "/research?study=s1#token", "/research?token=secret"]) expect(safeResearchContext({ path, scrollY: 1 })).toBeUndefined();
  });
});


describe("same-site login return", () => {
  it("preserves public route context and only valid private identifiers", () => {
    expect(siteLoginReturn("/reports/2026-11-28", "?version=abc&section=chapter-3")).toBe("/#/reports/2026-11-28?version=abc&section=chapter-3");
    expect(siteLoginReturn("/research/archives", "?unsafe=discard")).toBe("/#/research/archives");
    expect(siteLoginReturn("/topics/kv-cache")).toBe("/#/topics/kv-cache");
    expect(siteLoginReturn("/group-mods/mod-1/prs")).toBe("/#/group-mods/mod-1/prs");
    expect(siteLoginReturn("/research", "?study=s1&job=j1&token=discard")).toBe("/#/research?study=s1&job=j1");
    expect(siteLoginReturn("/research/admin", "?return_to=https://other.org")).toBe("/#/research/admin");
  });
  it("never produces an external, injected or unrecognized return target", () => {
    for (const path of ["https://other.org", "//other.org", "/auth/github/callback", "/unknown", "/reports/%255cother", "/topics/%2523private", "/reports/\\other", "/reports/has space"]) expect(siteLoginReturn(path)).toBe("/#/");
    expect(siteLoginReturn("/reports", "?x=%250d%250aLocation:https://other.org")).toBe("/#/reports");
    expect(siteLoginReturn("/topics", "?x=%" )).toBe("/#/topics");
    expect(siteLoginReturn("/reports", "#//other.org")).toBe("/#/reports");
  });
});
