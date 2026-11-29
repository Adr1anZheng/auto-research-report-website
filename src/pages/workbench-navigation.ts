import { privateLocation, validId } from "./workbench-api";
export const adminLocation = "/research/admin";
export const archivesLocation = "/research/archives";
export type ResearchContext = { path: string; scrollY: number };
export function researchPath(search = "") {
  const params = new URLSearchParams(search);
  const studies = params.getAll("study"), jobs = params.getAll("job");
  if (studies.length > 1 || jobs.length > 1 || studies.some((v) => !validId(v)) || jobs.some((v) => !validId(v)) || (jobs.length && !studies.length)) return "/research";
  return privateLocation(studies[0], jobs[0]);
}
export function safeResearchContext(value: unknown): ResearchContext | undefined {
  if (!value || typeof value !== "object") return;
  const { path, scrollY } = value as Partial<ResearchContext>;
  if (typeof path !== "string" || !/^\/research(?:\?|$)/.test(path) || path.includes("#")) return;
  const clean = researchPath(path.includes("?") ? path.slice(path.indexOf("?")) : "");
  if (clean !== path) return;
  return { path: clean, scrollY: typeof scrollY === "number" && Number.isFinite(scrollY) ? Math.max(0, Math.min(scrollY, 10000000)) : 0 };
}

/** OAuth returns only to a known route inside this site's hash router. */
export function siteLoginReturn(pathname: string, search = ""): string {
  if (pathname === adminLocation || pathname === archivesLocation) return "/#" + pathname;
  if (pathname === "/research") return "/#" + researchPath(search);
  if (!/^\/(?:$|(?:reports|topics|group-mods|contributors|statistics|items|runs)(?:\/|$))/.test(pathname)) return "/#/";
  const safe = (path: string) => {
    if (path.length > 2048 || !path.startsWith("/#/")) return false;
    try {
      let decoded = path;
      for (let i = 0; i < 3; i++) decoded = decodeURIComponent(decoded);
      return !/[\\\u0000-\u0020\u007f]/.test(decoded) && !decoded.slice(2).includes("#");
    } catch { return false; }
  };
  const base = "/#" + pathname;
  if (!safe(base)) return "/#/";
  const full = base + search;
  return (!search || search.startsWith("?")) && safe(full) ? full : base;
}
