// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkbenchAudit from "./WorkbenchAudit";
import { WorkbenchApi, type AuditItem } from "./workbench-api";
import { auditFilterValues, auditAction, emptyAuditFilters } from "./workbench-admin-model";

const event = (id: string, action = "member.admit", login = "alice"): AuditItem => ({ id, action, actorType: "member", actorUserId: "admin", actorGithubLogin: "admin", targetUserId: "alice", targetGithubLogin: login, createdAt: "2026-11-29T00:00:00Z", result: "success" });
const json = (events: unknown[], total = events.length, next_offset: number | null = null) => new Response(JSON.stringify({ events, total, next_offset }), { status: 200, headers: { "content-type": "application/json" } });
let fetcher: ReturnType<typeof vi.fn>;
let handler: (url: URL) => Promise<Response>;
function show() { return render(<WorkbenchAudit api={new WorkbenchApi()} available />); }
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-29T00:00:00Z"));
  handler = async () => json([event("first")]);
  fetcher = vi.fn((input: string) => handler(new URL(input, "http://localhost")));
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("audit management filters", () => {
  it("names precise operations without guessing legacy member changes", () => {
    expect(auditAction(event("a"))).toBe("新增用户");
    expect(auditAction(event("b", "member.disable"))).toBe("停用成员");
    expect(auditAction(event("c", "member.enable"))).toBe("重新启用成员");
    expect(auditAction(event("d", "member.limits.update"))).toBe("修改上限");
    expect(auditAction(event("e", "member.update"))).toBe("更新成员设置");
  });
  it("sends all filters to the backend using inclusive local days and an exclusive next-day bound", async () => {
    show(); await screen.findByRole("table", { name: "操作记录" });
    fireEvent.change(screen.getByLabelText("操作类型"), { target: { value: "member.admit" } });
    fireEvent.change(screen.getByLabelText("执行人"), { target: { value: " @admin " } });
    fireEvent.change(screen.getByLabelText("对象成员"), { target: { value: "@alice" } });
    fireEvent.change(screen.getByLabelText("操作结果"), { target: { value: "success" } });
    fireEvent.change(screen.getByLabelText("操作起始日"), { target: { value: "2026-11-29" } });
    fireEvent.change(screen.getByLabelText("操作截止日"), { target: { value: "2026-11-29" } });
    fireEvent.click(screen.getByRole("button", { name: "筛选" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const query = new URL(fetcher.mock.calls[1][0], "http://localhost").searchParams;
    expect(Object.fromEntries(query)).toEqual({ limit: "50", offset: "0", action: "member.admit", actor: "admin", target: "alice", result: "success", from: "2026-11-28T16:00:00.000Z", until: "2026-11-29T16:00:00.000Z" });
    expect(within(await screen.findByRole("table", { name: "操作记录" })).getByText("新增用户")).toBeTruthy();
  });
  it("retains the active server filters when loading the next page", async () => {
    handler = async url => url.searchParams.get("offset") === "50"
      ? json([event("last", "member.enable", "last-member")], 51)
      : json(Array.from({ length: 50 }, (_, n) => event("row-" + n)), 51, 50);
    show(); await screen.findByRole("table", { name: "操作记录" });
    fireEvent.change(screen.getByLabelText("操作类型"), { target: { value: "member" } });
    fireEvent.click(screen.getByRole("button", { name: "筛选" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole("button", { name: "加载更多操作记录" }));
    await screen.findByText("@last-member");
    const last = new URL(fetcher.mock.calls.at(-1)![0], "http://localhost");
    expect(last.searchParams.get("action")).toBe("member"); expect(last.searchParams.get("offset")).toBe("50");
    expect(screen.getByRole("table", { name: "操作记录" }).querySelectorAll("tbody tr")).toHaveLength(51);
  });
  it("rejects invalid ranges before sending and clears previous filter drafts", async () => {
    show(); await screen.findByRole("table", { name: "操作记录" });
    fireEvent.change(screen.getByLabelText("操作起始日"), { target: { value: "2026-11-29" } });
    fireEvent.change(screen.getByLabelText("操作截止日"), { target: { value: "2026-11-28" } });
    fireEvent.click(screen.getByRole("button", { name: "筛选" }));
    expect(await screen.findByRole("alert")).toBeTruthy(); expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "清除筛选" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect((screen.getByLabelText("操作起始日") as HTMLInputElement).value).toBe("");
    expect(fetcher.mock.calls.at(-1)![0]).toBe("/api/admin/audit?limit=50&offset=0");
  });
  it("does not let a late old-filter response overwrite the cleared list", async () => {
    let release: (value: Response) => void = () => {};
    handler = url => url.searchParams.has("actor") ? new Promise(resolve => { release = resolve; }) : Promise.resolve(json([event("current")]));
    show(); await screen.findByRole("table", { name: "操作记录" });
    fireEvent.change(screen.getByLabelText("执行人"), { target: { value: "admin" } });
    fireEvent.click(screen.getByRole("button", { name: "筛选" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "清除筛选" }));
    await screen.findByRole("table", { name: "操作记录" });
    await act(async () => { release(json([event("late", "member.admit", "late-member")])); });
    expect(screen.queryByText("@late-member")).toBeNull();
  });
  it("removes recorded identities immediately when current access becomes unavailable", async () => {
    const api = new WorkbenchApi(); const view = render(<WorkbenchAudit api={api} available />);
    await screen.findByRole("table", { name: "操作记录" });
    view.rerender(<WorkbenchAudit api={api} available={false} />);
    await waitFor(() => expect(screen.queryByRole("table", { name: "操作记录" })).toBeNull());
  });
  it("validates identity and date ranges without altering actual audit facts", () => {
    expect(auditFilterValues({ ...emptyAuditFilters, actor: "系统" }).actor).toBe("系统");
    expect(() => auditFilterValues({ ...emptyAuditFilters, actor: "' OR 1=1" })).toThrow();
    expect(() => auditFilterValues({ ...emptyAuditFilters, fromDay: "2026-02-30" })).toThrow();
  });
});
