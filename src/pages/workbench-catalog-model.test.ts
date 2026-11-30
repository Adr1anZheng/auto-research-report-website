import { describe, expect, it } from "vitest";
import { catalogFilters, emptyResearchFilters, generationFailureLabel } from "./workbench-catalog-model";
import { auditAction, auditActor, auditResult } from "./workbench-admin-model";
describe("catalog filter and audit meaning",()=>{
  it("converts Beijing selected dates to inclusive UTC start and exclusive next-day end",()=>{
    expect(catalogFilters({...emptyResearchFilters,fromDay:"2026-11-28",untilDay:"2026-11-28",status:"failed",archive:"archived"},"records")).toMatchObject({from:"2026-11-27T16:00:00.000Z",until:"2026-11-28T16:00:00.000Z",status:"failed"});
    const reports=catalogFilters({...emptyResearchFilters,status:"failed",archive:"archived"},"reports");expect(reports.archive).toBe("archived");expect(reports).not.toHaveProperty("status");
    expect(()=>catalogFilters({...emptyResearchFilters,fromDay:"2026-11-29",untilDay:"2026-11-28"},"reports")).toThrow();expect(()=>catalogFilters({...emptyResearchFilters,studyId:"../other"},"records")).toThrow();
  });
  it("does not invent an explanation for an unrecognized failure or offer admin retries",()=>{expect(generationFailureLabel("interrupted")).toContain("中断");expect(generationFailureLabel("unknown_failure")).toBe("失败类别未识别");expect(generationFailureLabel()).toBe("失败原因未提供");});
  it("distinguishes durable deletion confirmation, actual purge and authorized reads",()=>{
    expect(auditAction({action:"report.admin_read"})).toBe("管理员读取报告");expect(auditResult({action:"report.admin_read",result:"ok"})).toBe("已读取");expect(auditResult({action:"report.delete",result:"ok"})).toBe("删除已确认");expect(auditResult({action:"report.purge",result:"ok"})).toBe("已清理");expect(auditResult({action:"report.purge",result:"failed"})).toBe("失败");expect(auditActor({action:"report.archive",actorType:"system"})).toBe("系统");
  });
});
