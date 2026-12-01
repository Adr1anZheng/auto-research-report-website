// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import ResearchWorkbench from "./ResearchWorkbench";
import { WorkbenchSessionProvider } from "./WorkbenchSession";
import { parseMember, WorkbenchApi } from "./workbench-api";
import { adminLocation } from "./workbench-navigation";

const member = { user_id: "local-admin", github_id: null, auth_kind: "local", github_login: "IntelliStream", is_admin: true, status: "active", daily_generation_limit: 5, active_job_limit: 1 };
const session = { authenticated: true, member, csrf_token: "test-csrf", expires_at: "2099-01-01T00:00:00Z" };
const json = (value: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json", ...headers } });
const anonymous = () => json({ detail: { code: "authentication_required", message: "请登录" } }, 401);
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubEnv("VITE_WORKBENCH_MODE", "enabled");
  vi.stubEnv("VITE_WORKBENCH_ORIGIN", "");
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  fetcher = vi.fn(async (path: string) => {
    if (path === "/api/session") return anonymous();
    if (path === "/auth/local/login") return json(session);
    if (path.startsWith("/api/admin/members")) return json({ members: [member], next_offset: null });
    if (path.startsWith("/api/research/studies")) return json({ studies: [], total: 0, limit: 20, offset: 0 });
    if (path === "/api/research/usage") return json({ accepted: 0, charged: 0, refunded: 0, succeeded: 0, failed: 0, active: 0, dailyGenerationLimit: 5, activeJobLimit: 1 });
    throw new Error("Unexpected controlled endpoint");
  });
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
function show(path = adminLocation) {
  return render(<MemoryRouter initialEntries={[path]}><WorkbenchSessionProvider><ResearchWorkbench /></WorkbenchSessionProvider></MemoryRouter>);
}
async function expand() {
  const toggle = await screen.findByRole("button", { name: "管理员本地账密登录" });
  fireEvent.click(toggle);
  return toggle;
}
function fill() {
  fireEvent.change(screen.getByLabelText("管理员用户名"), { target: { value: "IntelliStream" } });
  fireEvent.change(screen.getByLabelText("密码"), { target: { value: "controlled-test-password" } });
}

describe("local administrator login", () => {
  it("keeps GitHub prominent and the accessible local form collapsed by default", async () => {
    show();
    const link = await screen.findByRole("link", { name: "使用 GitHub 登录" });
    expect(link.classList.contains("wb-primary")).toBe(true);
    expect(screen.queryByLabelText("管理员用户名")).toBeNull();
    const toggle = screen.getByRole("button", { name: "管理员本地账密登录" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByLabelText("管理员用户名").getAttribute("autocomplete")).toBe("username");
    expect(screen.getByLabelText("密码").getAttribute("autocomplete")).toBe("current-password");
    expect(screen.getByLabelText("密码").getAttribute("type")).toBe("password");
    expect((screen.getByRole("button", { name: "管理员登录" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("logs in with JSON and opens local admin access without a GitHub ID", async () => {
    show(); await expand(); fill();
    const password = screen.getByLabelText("密码") as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "管理员登录" }));
    expect(password.value).toBe("");
    await screen.findByText("本地管理员账号");
    expect(screen.getByText("@IntelliStream")).toBeTruthy();
    expect(screen.queryByText("GitHub ID null")).toBeNull();
    expect(screen.queryByRole("link", { name: "使用 GitHub 登录" })).toBeNull();
    const request = fetcher.mock.calls.find(call => call[0] === "/auth/local/login")!;
    expect(request[1]).toMatchObject({ method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", headers: { "Content-Type": "application/json" } });
    expect(JSON.parse(request[1].body)).toEqual({ username: "IntelliStream", password: "controlled-test-password" });
    expect(request[1].headers["X-CSRF-Token"]).toBeUndefined();
    expect(password.value).toBe("");
  });

  it("enters the research workbench immediately after login", async () => {
    show("/research"); await expand(); fill();
    fireEvent.click(screen.getByRole("button", { name: "管理员登录" }));
    await screen.findByText("还没有研究");
  });

  it.each([[401, undefined, "用户名或密码错误。"], [429, "37", "登录尝试过于频繁，请 37 秒后重试。"], [429, undefined, "登录尝试过于频繁，请稍后重试。"], [503, undefined, "登录暂未完成，请检查网络或稍后重试。"]] as const)("shows safe inline feedback for %s", async (status, retry, message) => {
    fetcher.mockImplementation(async (path: string) => path === "/api/session" ? anonymous() : json({ detail: { code: status === 429 ? "rate_limited" : "invalid_credentials", message: "unsafe server text" } }, status, retry ? { "Retry-After": retry } : {}));
    show(); await expand(); fill();
    fireEvent.click(screen.getByRole("button", { name: "管理员登录" }));
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(screen.getByRole("link", { name: "使用 GitHub 登录" })).toBeTruthy();
    expect(screen.queryByText("unsafe server text")).toBeNull();
  });

  it("clears passwords on collapse and unmount", async () => {
    const rendered = show(); const toggle = await expand(); fill();
    const first = screen.getByLabelText("密码") as HTMLInputElement;
    fireEvent.click(toggle);
    expect(first.value).toBe("");
    fireEvent.click(toggle);
    expect((screen.getByLabelText("密码") as HTMLInputElement).value).toBe("");
    fill(); const second = screen.getByLabelText("密码") as HTMLInputElement;
    rendered.unmount(); expect(second.value).toBe("");
  });

  it("does not let an older anonymous refresh erase a successful login", async () => {
    show(); await expand(); fill();
    let finish!: (value: Response) => void;
    fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "管理员登录" }));
    await screen.findByText("本地管理员账号");
    await act(async () => { finish(anonymous()); });
    expect(screen.getByText("本地管理员账号")).toBeTruthy();
  });
});

describe("local login API boundary", () => {
  it.each([null, 1, 123])("accepts supported member ID %s", github_id => {
    expect(parseMember({ ...member, github_id }).github_id).toBe(github_id);
  });
  it.each([0, -1, "123", 1.5, undefined, NaN])("rejects invalid GitHub ID %s", github_id => {
    expect(() => parseMember({ ...member, github_id })).toThrow();
  });
  it("accepts optional auth kind but rejects unexpected kinds", () => {
    expect(parseMember({ ...member, auth_kind: undefined }).auth_kind).toBeUndefined();
    expect(parseMember(member).auth_kind).toBe("local");
    expect(() => parseMember({ ...member, auth_kind: "unknown" })).toThrow();
  });
  it.each([401, 403, 429, 503])("never rejects a prior session on login status %s", async status => {
    fetcher.mockResolvedValue(json({ detail: { code: "invalid_credentials", message: "error" } }, status, { "Retry-After": "12" }));
    const api = new WorkbenchApi(); api.onSessionRejected = vi.fn();
    await expect(api.loginLocal("IntelliStream", "controlled-test-password")).rejects.toMatchObject({ status, retryAfter: status === 429 ? 12 : undefined });
    expect(api.onSessionRejected).not.toHaveBeenCalled();
  });
  it.each(["0", "-1", "1.5", "tomorrow", "99999999999999999999"])("ignores invalid Retry-After %s", async retry => {
    fetcher.mockResolvedValue(json({ detail: { code: "rate_limited" } }, 429, { "Retry-After": retry }));
    await expect(new WorkbenchApi().loginLocal("name", "password")).rejects.toMatchObject({ status: 429, retryAfter: undefined });
  });
  it("handles network errors without invalidating a session", async () => {
    fetcher.mockRejectedValue(new TypeError("controlled network failure"));
    const api = new WorkbenchApi(); api.onSessionRejected = vi.fn();
    await expect(api.loginLocal("name", "password")).rejects.toMatchObject({ code: "network_error" });
    expect(api.onSessionRejected).not.toHaveBeenCalled();
  });
  it("sets CSRF immediately for the next protected write", async () => {
    const api = new WorkbenchApi(); await api.loginLocal("IntelliStream", "controlled-test-password");
    fetcher.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await api.logout();
    expect(fetcher.mock.calls.at(-1)?.[1].headers["X-CSRF-Token"]).toBe("test-csrf");
  });
});
