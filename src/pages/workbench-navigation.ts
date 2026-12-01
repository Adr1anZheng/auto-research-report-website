import { validId } from "./workbench-api";
export const adminLocation = "/research/admin";
export const archivesLocation = "/research/archives";
export const loginLocation = "/login";
export const registerLocation = "/register";
export type ResearchContext = { path: string; scrollY: number };
export function researchPath(search = "") {
  const params = new URLSearchParams(search), studies = params.getAll("study"), conversations = params.getAll("conversation"), jobs = params.getAll("job");
  const overview = params.getAll("view").length === 1 && params.get("view") === "reports";
  if (studies.length > 1 || conversations.length > 1 || jobs.length > 1 || (studies.length > 0 && conversations.length > 0) ||
    [...studies, ...conversations, ...jobs].some(id => !validId(id)) || (jobs.length && !studies.length && !conversations.length && !overview)) return "/research";
  const next = new URLSearchParams();
  if (studies[0]) next.set("study", studies[0]); if (conversations[0]) next.set("conversation", conversations[0]); if (jobs[0]) next.set("job", jobs[0]); if (overview) next.set("view", "reports");
  return "/research" + (next.size ? "?" + next : "");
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

/** Validate every decoding layer before handing a target to the hash router or OAuth. */
export function safeNextPath(raw: string | null | undefined, fallback = "/research"): string {
  if (!raw || raw.length > 2046 || raw !== raw.trim()) return fallback;
  const question = raw.indexOf("?"), pathname = question < 0 ? raw : raw.slice(0, question);
  // Only single-encoded query spaces normalize safely through the backend's unquote.
  const search = question < 0 ? "" : raw.slice(question).replace(/%20/gi, "+");
  const normalized = pathname + search;
  let decoded = normalized;
  for (let i = 0; i <= 3; i++) {
    if (!decoded.startsWith("/") || decoded.startsWith("//") || /[\\\u0000-\u0020\u007f#]|\s/u.test(decoded)) return fallback;
    const pathname = decoded.split("?")[0];
    if (/\s/.test(pathname) || /^\/(?:login|register)/i.test(pathname) || pathname.split("/").some(part => part === "." || part === "..")) return fallback;
    // Routes are deliberately allowlisted; auth endpoints and unknown routes never qualify.
    if (!/^\/(?:$|research(?:\/(?:admin|archives))?$|(?:reports|topics|group-mods|contributors|statistics|items|runs)(?:\/[^/?]+)*$)/.test(pathname)) return fallback;
    if (!decoded.includes("%")) break;
    if (i === 3) return fallback;
    try { decoded = decodeURIComponent(decoded); } catch { return fallback; }
  }
  // Encoded route segments are unnecessary for these fixed entry points.
  if (pathname === "/research") return researchPath(search);
  if (pathname === adminLocation || pathname === archivesLocation) return pathname;
  return normalized;
}
export function loginRouteFor(pathname: string, search = ""): string {
  const next = pathname === loginLocation || pathname === registerLocation
    ? safeNextPath(new URLSearchParams(search).get("next")) : safeNextPath(pathname + search);
  return `${loginLocation}?next=${encodeURIComponent(next)}`;
}
export function registerRouteFor(next: string): string {
  return `${registerLocation}?next=${encodeURIComponent(safeNextPath(next))}`;
}
export function githubLoginHref(next: string): string {
  return `/auth/github/login?${new URLSearchParams({ return_to: "/#" + safeNextPath(next) })}`;
}
