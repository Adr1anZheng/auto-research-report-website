import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkbenchApi, WorkbenchError, TimeoutError, isTimeout, isAbort, parseJob, workbenchEntry, validUsageDay } from "./workbench-api";
const member = { user_id: "a", github_id: 11, github_login: "controlled-a", is_admin: false, status: "active", daily_generation_limit: 5, active_job_limit: 1 };
const session = { authenticated: true, member, csrf_token: "test-csrf", expires_at: "2099-01-01T00:00:00Z" };
const study = { id: "s1", name: "测试研究", description: "", createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T00:00:00Z", reportCount: 0, activeJobCount: 0 };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-29T00:00:00Z")); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });
describe("same-origin workbench client", () => {
  it("rejects missing identity before a write and uses CSRF and a stable operation key once authenticated", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(json(study)); vi.stubGlobal("fetch", fetcher);
    const api = new WorkbenchApi(); await expect(api.createStudy("研究", "", "op")).rejects.toMatchObject({ status: 401 });
    expect(fetcher).not.toHaveBeenCalled(); await api.session(); await api.createStudy("研究", "", "same-operation");
    expect(fetcher.mock.calls[1][0]).toBe("/api/research/studies");
    expect(fetcher.mock.calls[1][1]).toMatchObject({ credentials: "same-origin", cache: "no-store", redirect: "error", headers: { "X-CSRF-Token": "test-csrf", "Idempotency-Key": "same-operation" } });
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ name: "研究", description: "" });
  });
  it("does not retry uncertain submissions or silently switch endpoints", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json(session)).mockRejectedValueOnce(new TypeError("network")); vi.stubGlobal("fetch", fetcher);
    const api = new WorkbenchApi(); await api.session(); await expect(api.generate("s1", "测试问题", 30, "operation")).rejects.toMatchObject({ uncertain: true }); expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("rejects parent mismatches and report paths outside the authenticated job", () => {
    const job = { id: "j1", studyId: "s1", number: 1, query: "测试问题", days: 30, createdAt: "2026-11-28T00:00:00Z", status: "complete" };
    expect(() => parseJob(job, "s2")).toThrow();
    for (const url of ["https://other.org/report.html", "/api/research/jobs/j1/report.html", "/api/research/studies/s2/jobs/j1/report.html"]) expect(() => parseJob({ ...job, report: { html: url } }, "s1")).toThrow();
    expect(parseJob({ ...job, report: { html: "/api/research/studies/s1/jobs/j1/report.html" } }, "s1").report?.html).toContain("/studies/s1/jobs/j1/");
  });
  it("shows the producer needs_revision result as a review warning", () => {
    const job = parseJob({ id: "j1", studyId: "s1", number: 1, query: "测试问题", days: 30,
      createdAt: "2026-11-28T00:00:00Z", status: "complete",
      reviewStatus: "needs_revision", synthesisStatus: "insufficient_evidence" }, "s1");
    expect(job.reviewStatus).toBe("needs_review");
    expect(job.synthesisStatus).toBe("insufficient_evidence");
  });
  it("invalidates late responses after identity is cleared", async () => {
    let resolve!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => new Promise<Response>((done) => { resolve = done; })));
    const api = new WorkbenchApi(); const request = api.study("s1"); api.clear(); resolve(json(study)); await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });
  it("notifies session rejection on direct protected file access", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: { code: "not_authenticated", message: "请重新登录" } }, 401)));
    const api = new WorkbenchApi(), rejected = vi.fn(); api.onSessionRejected = rejected;
    await expect(api.report("s1", "j1", "pdf")).rejects.toMatchObject({ status: 401 }); expect(rejected).toHaveBeenCalledOnce();
  });
  it("accepts only a fixed clean HTTPS origin for the public gateway", () => {
    expect(workbenchEntry("https://research.example.org")).toBe("https://research.example.org/#/research");
    for (const input of [undefined, "http://example.org", "//example.org", "https://name:secret@example.org", "https://example.org/path", "https://example.org/?token=x", "https://a.trycloudflare.com"]) expect(workbenchEntry(input)).toBeUndefined();
  });
});


describe("session-check classification and account boundaries", () => {
  it.each([[401, "authentication_required"], [403, "member_not_allowed"], [503, "github_unavailable"]])("leaves %s/%s session classification to the provider", async (status, code) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: { code } }, Number(status))));
    const api = new WorkbenchApi(), rejected = vi.fn(); api.onSessionRejected = rejected;
    await expect(api.session()).rejects.toMatchObject({ code, status }); expect(rejected).not.toHaveBeenCalled();
  });
  it("invalidates the previous account's late protected response and uses the new account's CSRF", async () => {
    let resolve!: (response: Response) => void;
    const next = { ...session, member: { ...member, user_id: "b", github_id: 22, github_login: "controlled-b" }, csrf_token: "b-csrf" };
    const fetcher = vi.fn().mockResolvedValueOnce(json(session)).mockImplementationOnce(() => new Promise<Response>((done) => { resolve = done; }))
      .mockResolvedValueOnce(json(next)).mockResolvedValueOnce(json(study)); vi.stubGlobal("fetch", fetcher);
    const api = new WorkbenchApi(), rejected = vi.fn(); api.onSessionRejected = rejected; await api.session();
    const oldRead = api.study("s1"); await api.session(); resolve(json({ detail: { code: "session_revoked" } }, 401));
    await expect(oldRead).rejects.toMatchObject({ name: "AbortError" }); expect(rejected).not.toHaveBeenCalled();
    await api.createStudy("研究", "", "new-account-operation");
    expect(fetcher.mock.calls[3][1].headers["X-CSRF-Token"]).toBe("b-csrf");
  });
  it("does not let a late malformed protected body revoke a newly validated account", async () => {
    let rejectBody!: (reason?: unknown) => void;
    const response = new Response("", { status: 401 });
    response.json = () => new Promise((_, reject) => { rejectBody = reject; });
    const fetcher = vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(response)
      .mockResolvedValueOnce(json({ ...session, member: { ...member, user_id: "b" } })); vi.stubGlobal("fetch", fetcher);
    const api = new WorkbenchApi(), rejected = vi.fn(); api.onSessionRejected = rejected; await api.session();
    const oldRead = api.study("s1"); await Promise.resolve(); await api.session(); rejectBody(new SyntaxError("late malformed response"));
    await expect(oldRead).rejects.toMatchObject({ name: "AbortError" }); expect(rejected).not.toHaveBeenCalled();
  });
  it("does not accept an already-expired successful session response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ ...session, expires_at: "2000-01-01T00:00:00Z" })));
    await expect(new WorkbenchApi().session()).rejects.toMatchObject({ code: "session_expired", status: 401 });
  });
});


it("preserves producer quality outcomes independently of legacy review normalization", () => {
  const job = parseJob({ id: "j", studyId: "s1", number: 8, query: "质量状态", days: 30, status: "complete", createdAt: "2026-11-28T00:00:00Z", reviewStatus: "needs_revision", synthesisStatus: "insufficient_evidence" }, "s1");
  expect(job.reviewOutcome).toBe("needs_revision"); expect(job.synthesisOutcome).toBe("insufficient_evidence");
});


describe("safe administration projections", () => {
  it("uses a confirmed member response and rejects a different target as uncertain", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(json({ member: { ...member, daily_generation_limit: 8, active_job_limit: 2 } })).mockResolvedValueOnce(json({ member: { ...member, user_id: "other" } }));
    vi.stubGlobal("fetch", fetcher); const api = new WorkbenchApi(); await api.session();
    expect(await api.updateMember("a", { daily_generation_limit: 7, active_job_limit: 1 })).toMatchObject({ user_id: "a", daily_generation_limit: 8, active_job_limit: 2 });
    await expect(api.updateMember("a", { daily_generation_limit: 7 })).rejects.toMatchObject({ uncertain: true });
  });
  it("preserves the historical day and already-net charge, without manufacturing missing counts or copying private fields", async () => {
    const payload = { day: "2026-11-27", usage: [{ userId: "not-first-page", githubLogin: "historical-user", day: "2026-11-27", accepted: 4, charged: 3, refunded: 1, succeeded: 2, active: 99, query: "private query", report: "private report" }] };
    const fetcher = vi.fn().mockResolvedValue(json(payload)); vi.stubGlobal("fetch", fetcher); const api = new WorkbenchApi(); const result = await api.adminUsage("2026-11-27");
    expect(result.day).toBe("2026-11-27"); expect(result.items[0].usage.charged).toBe(3); expect(result.items[0].usage.failed).toBeUndefined();
    expect(result.items[0]).toMatchObject({ userId: "not-first-page", githubLogin: "historical-user" }); expect(JSON.stringify(result)).not.toMatch(/active|private/);
    expect(fetcher.mock.calls[0][0]).toBe("/api/admin/research/usage?day=2026-11-27");
  });
  it("rejects a missing or mismatched day and invalid calendar dates instead of calling them today", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ usage: [] })).mockResolvedValueOnce(json({ day: "2026-11-28", usage: [] })));
    const api = new WorkbenchApi(); await expect(api.adminUsage("2026-11-27")).rejects.toMatchObject({ code: "invalid_response" }); await expect(api.adminUsage("2026-11-27")).rejects.toMatchObject({ code: "invalid_response" });
    expect(validUsageDay("2026-02-30")).toBe(false); expect(validUsageDay("2026-11-27")).toBe(true);
  });
  it("projects only queue metadata, preserves missing durations, and follows the actual audit cursor", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json({ total: 1, jobs: [{ id: "job", studyId: "study", userId: "owner", githubLogin: "owner-name", status: "running", waitSeconds: 12.5, runningSeconds: null, query: "private", model: "private" }] }))
      .mockResolvedValueOnce(json({ events: [{ id: "evt", action: "member.update", userId: "admin", actorType: "member", actorGithubLogin: "admin-name", targetUserId: "target", targetGithubLogin: "target-name", query: "private", exception: "private" }], total: 101, next_offset: 100 }));
    vi.stubGlobal("fetch", fetcher); const api = new WorkbenchApi(); const queue = await api.queue();
    expect(queue.items[0]).toMatchObject({ waitSeconds: 12.5, runningSeconds: null, githubLogin: "owner-name" }); expect(JSON.stringify(queue)).not.toContain("private");
    const audit = await api.audit(50); expect(audit.nextOffset).toBe(100); expect(audit.items[0]).toMatchObject({ userId: "admin", targetUserId: "target", actorType: "member" }); expect(JSON.stringify(audit)).not.toContain("private");
    expect(fetcher.mock.calls[1][0]).toBe("/api/admin/audit?limit=50&offset=50");
  });
  it("notifies permission rejection for admin requests so cached management data can be cleared", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: { code: "admin_required" } }, 403)));
    const api = new WorkbenchApi(), rejected = vi.fn(); api.onSessionRejected = rejected; await expect(api.members()).rejects.toMatchObject({ status: 403 }); expect(rejected).toHaveBeenCalledOnce();
  });
});


it("distinguishes the website's explicit pre-acceptance readiness rejection from unknown generation outcomes", async () => {
  const error = (code: string) => json({ detail: { code, message: "研究服务暂不可接收新的生成，请稍后重试。" } }, 503);
  const fetcher = vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(error("not_ready")).mockResolvedValueOnce(error("not_ready"))
    .mockResolvedValueOnce(error("service_unavailable")).mockResolvedValueOnce(error("not_ready"));
  vi.stubGlobal("fetch", fetcher); const api = new WorkbenchApi(); await api.session();
  await expect(api.generate("s1", "原研究问题", 30, "generation-key")).rejects.toMatchObject({ code: "not_ready", status: 503, uncertain: false });
  await expect(api.retry("s1", "j1", "retry-key")).rejects.toMatchObject({ code: "not_ready", uncertain: false });
  await expect(api.generate("s1", "原研究问题", 30, "generation-key")).rejects.toMatchObject({ code: "service_unavailable", uncertain: true });
  await expect(api.updateMember("a", { daily_generation_limit: 7 })).rejects.toMatchObject({ code: "not_ready", uncertain: true });
  expect(fetcher).toHaveBeenCalledTimes(5);
});

const receiptJob = { id: "accepted", studyId: "s1", number: 1, query: "已受理的问题", days: 30, status: "queued", createdAt: study.createdAt };
describe("accepted submission receipt validation", () => {
  it.each(["generate", "retry", "createStudy"] as const)("keeps %s uncertain after a malformed 2xx receipt", async method => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(json({ id: "incomplete" }, 202)));
    const api = new WorkbenchApi(); await api.session();
    const operation = method === "generate" ? api.generate("s1", "原参数", 30, "original")
      : method === "retry" ? api.retry("s1", "failed", "original") : api.createStudy("原名称", "", "original");
    await expect(operation).rejects.toMatchObject({ uncertain: true, status: 200, code: "invalid_response", message: expect.stringMatching(/无法解析.*尚未确认/) });
  });
  it.each(["generate", "retry"] as const)("preserves a specific field-validation error from %s", async method => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(json({ ...receiptJob, report: { html: "/wrong-report.html" } })));
    const api = new WorkbenchApi(); await api.session();
    await expect(method === "generate" ? api.generate("s1", "原参数", 30, "same") : api.retry("s1", "failed", "same"))
      .rejects.toMatchObject({ uncertain: true, status: 200, code: "invalid_report_path" });
  });
  it("leaves invalid identifiers, missing CSRF, and explicit 4xx rejections definite", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(json({ detail: { code: "quota_exceeded" } }, 429))
      .mockResolvedValueOnce(new Response("invalid JSON", { status: 400 })); vi.stubGlobal("fetch", fetcher);
    const api = new WorkbenchApi();
    await expect(api.generate("s1", "原参数", 30, "same")).rejects.toMatchObject({ uncertain: false, status: 401 });
    await expect(api.retry("../s1", "failed", "same")).rejects.toMatchObject({ uncertain: false }); expect(fetcher).not.toHaveBeenCalled();
    await api.session();
    await expect(api.generate("s1", "原参数", 30, "same")).rejects.toMatchObject({ uncertain: false, status: 429 });
    await expect(api.retry("s1", "failed", "same")).rejects.toMatchObject({ uncertain: false, status: 400 });
  });
});

describe("request deadlines and real cancellation", () => {
  const drain = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  it.each(["fetch", "blob", "json"] as const)("times out a stalled %s even if it ignores abort", async stage => {
    vi.useFakeTimers();
    const response = stage === "blob" ? new Response("", { headers: { "content-type": "text/html" } }) : json(study);
    if (stage === "blob") response.blob = vi.fn(() => new Promise<Blob>(() => {}));
    if (stage === "json") response.json = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", vi.fn(() => stage === "fetch" ? new Promise<Response>(() => {}) : Promise.resolve(response)));
    const api = new WorkbenchApi();
    const result = (stage === "json" ? api.study("s1") : api.report("s1", "j1", "html")).catch(error => error);
    await drain(); await vi.advanceTimersByTimeAsync(14_999);
    let settled = false; void result.then(() => { settled = true; }); await drain(); expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1); const error = await result;
    expect(error).toBeInstanceOf(TimeoutError); expect(error).toMatchObject({ name: "TimeoutError", code: "timeout", status: 0, uncertain: false });
    expect(error.message).toBe(stage === "json" ? "请求超时，请稍后重试。" : "读取报告文件超时，请检查网络后重试。");
    expect(isTimeout(error)).toBe(true); expect(isAbort(error)).toBe(false); expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["fetch", "blob", "json"] as const)("classifies an external abort during %s as cancellation and removes listeners", async stage => {
    vi.useFakeTimers(); let internal!: AbortSignal;
    const response = stage === "blob" ? new Response("", { headers: { "content-type": "text/html" } }) : json(study);
    if (stage === "blob") response.blob = () => new Promise<Blob>(() => {});
    if (stage === "json") response.json = () => new Promise(() => {});
    vi.stubGlobal("fetch", vi.fn((_path, options) => { internal = options.signal; return stage === "fetch" ? new Promise<Response>(() => {}) : Promise.resolve(response); }));
    const controller = new AbortController(), api = new WorkbenchApi();
    const result = (stage === "json" ? api.study("s1", controller.signal) : api.report("s1", "j1", "html", controller.signal)).catch(error => error);
    await drain(); const remove = vi.spyOn(internal, "removeEventListener"); controller.abort(); const error = await result;
    expect(error).toMatchObject({ name: "AbortError" }); expect(isAbort(error)).toBe(true); expect(isTimeout(error)).toBe(false);
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function)); expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["fetch", "json"] as const)("marks a write %s deadline uncertain at 30 seconds", async stage => {
    vi.useFakeTimers();
    const response = json(receiptJob); response.json = () => new Promise(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(session)).mockImplementationOnce(() => stage === "fetch" ? new Promise(() => {}) : Promise.resolve(response)));
    const api = new WorkbenchApi(); await api.session(); const result = api.generate("s1", "原问题", 30, "original-key").catch(error => error);
    await drain(); await vi.advanceTimersByTimeAsync(30_000);
    const error = await result;
    expect(error).toBeInstanceOf(TimeoutError); expect(error).toMatchObject({ code: "timeout", status: 0, uncertain: true, message: "请求超时，提交结果尚未确认。请检查本次提交结果，不要新建另一次生成。" });
    expect(isAbort(error)).toBe(false); expect(vi.getTimerCount()).toBe(0);
  });
  it("gives external cancellation priority over a simultaneous deadline", async () => {
    vi.useFakeTimers(); vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const controller = new AbortController(), api = new WorkbenchApi(), result = api.study("s1", controller.signal).catch(error => error);
    vi.advanceTimersByTime(15_000); controller.abort(); expect(isAbort(await result)).toBe(true);
    expect(isTimeout(new WorkbenchError("timeout", "timeout"))).toBe(true);
  });
});
