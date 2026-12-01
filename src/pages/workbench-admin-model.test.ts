import { describe, expect, it } from "vitest";
import { auditActions, auditAction, auditActor, auditResult, auditTarget, auditFilterValues, emptyAuditFilters, beijingDay, durationText, identityText, queueOrder, systemEvent } from "./workbench-admin-model";
describe("management semantics", () => {
  it("preserves local identity and local authentication audit semantics", () => {
    expect(identityText("local-id", null, "Alice.dev_1")).toBe("Alice.dev_1");
    expect(identityText(undefined, null, "Alice.dev_1")).toBe("未记录");
    expect(identityText("gh-id", "octocat", "Alice")).toBe("@octocat");
    const event = { action: "auth.local.login", actorUserId: "local-id", actorGithubLogin: null, actorUsername: "Alice.dev_1", targetUserId: "other", targetGithubLogin: null, targetUsername: "Bob.dev_2", result: "ok" };
    expect(auditActor(event)).toBe("Alice.dev_1"); expect(auditTarget(event).member).toBe("Bob.dev_2"); expect(auditResult(event)).toBe("已登录");
    for (const result of ["invalid_credentials", "account_locked", "username_taken", "rate_limited"]) expect(auditResult({ ...event, result })).not.toBe("结果未识别");
    expect(auditFilterValues({ ...emptyAuditFilters, actor: "Alice.dev_1", target: "Bob.dev_2" })).toMatchObject({ actor: "Alice.dev_1", target: "Bob.dev_2" });
    expect(() => auditFilterValues({ ...emptyAuditFilters, actor: "bad/name" })).toThrow("请输入有效的用户名或成员编号，执行人也可填系统。");
  });
  it.each([
    ["local_admin.provision", "创建本地管理员", "已完成"],
    ["local_admin.bootstrap", "初始化本地管理员", "已完成"],
    ["local_admin.rotate_password", "轮换本地管理员密码", "已完成"],
    ["local_admin.disable", "停用本地管理员", "已完成"],
    ["auth.local.register", "本地账号注册", "已注册"],
    ["auth.local.login", "本地账号登录", "已登录"],
    ["local.login", "本地管理员登录（历史）", "已登录"],
    ["login", "账号登录", "已登录"],
  ])("maps backend action %s and its successful results exactly", (action, label, result) => {
    expect(auditAction({ action })).toBe(label);
    expect(auditFilterValues({ ...emptyAuditFilters, action }).action).toBe(action);
    for (const success of ["ok", "accepted", "success", "saved", "complete"]) expect(auditResult({ action, result: success })).toBe(result);
  });
  it("gives all local and CLI audit actions distinct option labels", () => {
    const actions = ["auth.local.register", "auth.local.login", "local.login", "local_admin.provision", "local_admin.bootstrap", "local_admin.rotate_password", "local_admin.disable"];
    const labels = actions.map(action => auditActions[action]);
    expect(new Set(labels).size).toBe(actions.length);
    for (const label of labels) expect(Object.values(auditActions).filter(value => value === label)).toHaveLength(1);
  });
  it.each([["local_disabled", "本地账号已停用"], ["admin_required", "需要管理员权限"]])("maps rejected local authentication result %s", (result, label) => {
    for (const action of ["auth.local.login", "local.login"]) expect(auditResult({ action, result })).toBe(label);
  });
  it.each(["auth.local.admin_bootstrap", "local.register"])("excludes nonexistent audit filter alias %s", action => {
    expect(auditActions).not.toHaveProperty(action);
    expect(Object.keys(auditActions)).not.toContain(action);
    expect(auditAction({ action })).toBe("未识别的操作");
    expect(() => auditFilterValues({ ...emptyAuditFilters, action })).toThrow("请选择有效的操作类型。");
  });
  it.each(["administrator.bootstrap", "local_admin.provision", "local_admin.bootstrap", "local_admin.rotate_password", "local_admin.disable", "job.complete", "job.fail"])("recognizes system action %s while respecting explicit actors", action => {
    expect(systemEvent({ action })).toBe(true); expect(auditActor({ action })).toBe("系统");
    expect(systemEvent({ action, actorType: "member" })).toBe(false);
    expect(systemEvent({ action, actorType: "unknown" })).toBe(false);
    expect(systemEvent({ action: "auth.local.login", actorType: "system" })).toBe(true);
    expect(systemEvent({ action: "auth.local.register" })).toBe(false);
  });
  it("uses the Beijing acceptance day across the UTC midnight boundary", () => {
    expect(beijingDay(Date.parse("2026-11-28T15:59:59Z"))).toBe("2026-11-28");
    expect(beijingDay(Date.parse("2026-11-28T16:00:00Z"))).toBe("2026-11-29");
  });
  it("does not invent zero durations or usernames, and sorts queue submissions oldest first", () => {
    expect(durationText(undefined)).toBe("未提供"); expect(durationText(null)).toBe("—"); expect(durationText(0)).toBe("0秒"); expect(durationText(3601)).toBe("1小时0分");
    expect(identityText("stable-id")).toBe("账号 stable-id"); expect(identityText(undefined, "unbound-name")).toBe("未记录");
    const base = { studyId: "s", ownerUserId: "u", status: "queued" };
    expect(queueOrder([{ ...base, id: "late", createdAt: "2026-11-29T00:00:00Z" }, { ...base, id: "unknown" }, { ...base, id: "early", createdAt: "2026-11-28T00:00:00Z" }]).map((item) => item.id)).toEqual(["early", "late", "unknown"]);
  });
  it("treats a recorded job failure as worker failure even if audit logging succeeded", () => {
    const event = { action: "job.fail", userId: "owner", result: "ok", jobId: "job", studyId: "study" };
    expect(auditActor(event)).toBe("系统"); expect(auditResult(event)).toBe("失败"); expect(auditAction(event)).toBe("报告生成");
    expect(auditTarget(event)).toEqual({ member: "账号 owner", studyId: "study", jobId: "job" });
    expect(auditResult({ ...event, action: "job.complete" })).toBe("已生成");
  });
  it("keeps historical member updates generic and separates a recorded actor from its target", () => {
    const event = { action: "member.update", userId: "legacy-id", actorUserId: "admin", actorGithubLogin: "administrator", targetUserId: "member", targetGithubLogin: "target", result: "ok" };
    expect(auditActor(event)).toBe("@administrator"); expect(auditAction(event)).toBe("更新成员设置"); expect(auditTarget(event).member).toBe("@target");
    expect(auditTarget({ action: "member.update", userId: "admin" }).member).toBeUndefined();
    expect(auditActor({ action: "oauth.callback", result: "oauth_failed" })).toBe("未记录");
    expect(auditResult({ action: "login", result: "member_disabled" })).toBe("账号已停用");
    expect(auditResult({ action: "unknown", result: "traceback/private" })).toBe("结果未识别");
  });
  it("separates catalog reads, durable deletion and physical purge with actual actor and target", () => {
    const base = { actorType: "member" as const, actorUserId: "administrator", targetUserId: "owner", jobId: "report", result: "ok" };
    expect(auditActor({ ...base, action: "report.admin_read" })).toBe("账号 administrator");
    expect(auditTarget({ ...base, action: "report.admin_read" }).member).toBe("账号 owner");
    expect(auditResult({ ...base, action: "job.admin_read" })).toBe("已读取");
    expect(auditResult({ ...base, action: "report.delete" })).toBe("删除已确认");
    expect(auditResult({ ...base, actorType: "system", action: "report.purge" })).toBe("已清理");
    expect(auditActor({ ...base, actorType: "system", action: "report.archive" })).toBe("系统");
    expect(auditResult({ ...base, action: "report.purge", result: "failed" })).not.toBe("已清理");
  });
});
