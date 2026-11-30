// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ControlPlaneArchitecture from "./pages/ControlPlaneArchitecture";

const { readFileSync } = await vi.importActual<{
  readFileSync: (path: string, encoding: "utf8") => string;
}>("node:fs");
const baseCss = readFileSync("src/base.css", "utf8");
const legacyCss = readFileSync("src/style.css", "utf8");
const distributionCss = readFileSync("src/pages/direction-distribution.css", "utf8");
const groupModsCss = readFileSync("src/features/group-mods/group-mods.css", "utf8");
const controlPlaneCss = readFileSync("src/pages/control-plane-overview.css", "utf8");
const mainSource = readFileSync("src/main.tsx", "utf8");

function rules(css: string) {
  const style = document.createElement("style");
  style.textContent = css.replace(/^@import .+$/gm, "");
  document.head.append(style);
  const result = [...style.sheet!.cssRules].filter((rule): rule is CSSStyleRule => rule.type === CSSRule.STYLE_RULE);
  style.remove();
  return result;
}
function rule(css: string, selector: string) {
  const result = rules(css).filter(row => row.selectorText.split(",").map(part => part.trim()).includes(selector)).at(-1);
  expect(result, `Missing CSS rule: ${selector}`).toBeTruthy();
  return result!.style;
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("site-wide SVG focus and pointer regression guards", () => {
  it("loads mouse-focus suppression and visible keyboard fallback from the shared entry point", () => {
    expect(mainSource).toContain('import "./base.css"');
    for (const selector of ["svg:focus:not(:focus-visible)", "svg *:focus:not(:focus-visible)"]) {
      expect(rule(baseCss, selector).getPropertyValue("outline")).toBe("none");
    }
    for (const selector of ["svg:focus-visible", "svg *:focus-visible"]) {
      expect(rule(baseCss, selector).getPropertyValue("outline")).toBe("2px solid var(--brand-primary)");
      expect(rule(baseCss, selector).getPropertyValue("outline-offset")).toBe("3px");
    }
    expect(rule(baseCss, "button:focus-visible").getPropertyValue("outline")).toContain("var(--brand-primary)");
  });

  it.each([
    ["homepage", distributionCss, ".direction-distribution .distribution-ring svg"],
    ["MOD stages", groupModsCss, ".gm-stage-ring svg"],
    ["legacy directions", legacyCss, ".direction-donut svg"],
  ])("disables pointer targets on the entire %s donut and every descendant", (_, css, selector) => {
    for (const target of [selector, selector + " *"]) {
      expect(rule(css, target).getPropertyValue("pointer-events")).toBe("none");
    }
    expect(css).not.toMatch(/(?:distribution-slice|gm-stage-slice):(?:hover|focus)/);
  });

  it("uses a theme-colored stroke for keyboard-focused trend points without a rectangular outline", () => {
    const selector = '.trend-svg-wrap circle[role="button"]';
    expect(rule(legacyCss, selector + ":focus:not(:focus-visible)").getPropertyValue("outline")).toBe("none");
    const keyboard = rule(legacyCss, selector + ":focus-visible");
    expect(keyboard.getPropertyValue("outline")).toBe("none");
    expect(keyboard.getPropertyValue("stroke")).toBe("var(--brand-primary)");
    expect(keyboard.getPropertyValue("stroke-width")).toBe("4");
    expect(rule(legacyCss, ".trend-svg-wrap g:focus-within").getPropertyValue("opacity")).toBe("1");
  });

  it("keeps architecture SVG links navigable and highlights their rounded node for keyboard focus", () => {
    const { container } = render(<MemoryRouter><ControlPlaneArchitecture /></MemoryRouter>);
    const links = container.querySelectorAll<SVGAElement>("svg a.cp-arch-link");
    expect(links).toHaveLength(3);
    expect([...links].map(link => link.getAttribute("href"))).toEqual(["/?view=scheduling", "/?view=kv", "/?view=instances"]);
    for (const link of links) {
      expect(link.getAttribute("aria-label")).toMatch(/^进入.+专题$/);
      expect(link.getAttribute("tabindex")).not.toBe("-1");
      expect(link.querySelector("rect.cp-arch-node")?.getAttribute("rx")).toBe("10");
    }
    expect(rule(controlPlaneCss, ".acl-guide .cp-arch-map a.cp-arch-link:focus").getPropertyValue("outline")).toBe("none");
    const keyboard = rule(controlPlaneCss, ".cp-arch-link:focus-visible .cp-arch-node");
    expect(keyboard.getPropertyValue("stroke")).toBe("#a6efc5");
    expect(keyboard.getPropertyValue("stroke-width")).toBe("3");
    expect(container.innerHTML).not.toMatch(/<script\b|\son(?:click|keydown|focus)=/i);
  });
});
