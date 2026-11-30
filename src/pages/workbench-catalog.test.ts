import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkbenchApi, parseArchivedReport, parseAdminRecord, parseAdminReport, parseJob } from "./workbench-api";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
const member={user_id:"a",github_id:11,github_login:"controlled-a",is_admin:true,status:"active",daily_generation_limit:50,active_job_limit:3};
const session={authenticated:true,member,csrf_token:"controlled-csrf",expires_at:"2099-01-01T00:00:00Z"};
const quality={reviewStatus:"needs_revision",synthesisStatus:"insufficient_evidence",issues:["Actual retained limitation"],issuesTruncated:false};
const created="2026-11-28T00:00:00Z";
const report={id:"r1",reportId:"r1",jobId:"r1",userId:"a",githubLogin:"controlled-a",studyId:"s1",studyName:"原研究",number:7,query:"实际问题",days:30,finishedAt:created,userReadableUntil:new Date(Date.parse(created)+30*86400000).toISOString(),reportArchived:false,contentState:"ready",reportVersion:"fixed-version",quality,formats:{html:"/api/admin/research/reports/r1/report.html",json:"/api/admin/research/reports/r1/report.json"}};
beforeEach(()=>{vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-11-29T00:00:00Z"));});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.useRealTimers();});
describe("archive v3 client boundary",()=>{
  it("projects the owner deletion directory without leaking extras or requiring a live parent",()=>{
    const item=parseArchivedReport({reportId:"r1",studyId:"naturally-removed",studyName:"原研究",number:7,finishedAt:report.finishedAt,userReadableUntil:report.userReadableUntil,archivedAt:null,deleteState:"pending",query:"private question",quality,formats:report.formats,storage_key:"private/path"});
    expect(item).toMatchObject({reportId:"r1",studyId:"naturally-removed",deleteState:"pending"});expect(JSON.stringify(item)).not.toMatch(/private question|Actual retained limitation|report.html|storage_key/);
  });
  it("uses the exact owner archive cursor and stable study filter, with no body reads",async()=>{
    const fetcher=vi.fn().mockResolvedValue(json({reports:[],next_cursor:"opaque-next"}));vi.stubGlobal("fetch",fetcher);
    expect(await new WorkbenchApi().archives("opaque-previous","old-study")).toEqual({items:[],nextCursor:"opaque-next"});
    const url=new URL(fetcher.mock.calls[0][0],"https://site.example");expect(url.pathname).toBe("/api/research/archives");expect(url.searchParams.get("cursor")).toBe("opaque-previous");expect(url.searchParams.get("study_id")).toBe("old-study");expect(fetcher.mock.calls[0][1].credentials).toBe("same-origin");
  });
  it("confirms the exact deletion target and preserves pending versus complete",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(json({reportId:"r1",deleteState:"pending",operationId:"purge-1"},202)).mockResolvedValueOnce(json({reportId:"r1",deleteState:"complete",operationId:"purge-1"}));vi.stubGlobal("fetch",fetcher);
    const api=new WorkbenchApi();await api.session();expect(await api.deleteArchive("r1")).toMatchObject({deleteState:"pending",operationId:"purge-1"});expect(await api.deleteArchive("r1")).toMatchObject({deleteState:"complete",operationId:"purge-1"});
    expect(fetcher.mock.calls.slice(1).every(([path,options])=>path==="/api/research/archives/r1"&&options.method==="DELETE"&&options.headers["X-CSRF-Token"]==="controlled-csrf")).toBe(true);
  });
  it("does not claim deletion success from a different report's receipt",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(json(session)).mockResolvedValueOnce(json({reportId:"other",deleteState:"complete"})));
    const api=new WorkbenchApi();await api.session();await expect(api.deleteArchive("r1")).rejects.toMatchObject({uncertain:true,code:"invalid_delete_response"});
  });
  it("retains real owner quality and 30-day metadata without needing full JSON",()=>{
    const job=parseJob({id:"r1",studyId:"s1",number:7,query:"实际问题",days:30,status:"complete",createdAt:report.finishedAt,finishedAt:report.finishedAt,generatedAt:"2026-11-29T00:00:00Z",reportId:"r1",userReadableUntil:report.userReadableUntil,quality,reviewStatus:"needs_revision",report:{html:"/api/research/studies/s1/jobs/r1/report.html"}},"s1");
    expect(job.quality?.issues[0].reason).toBe("Actual retained limitation");expect(job.reportExpiresAt).toBe(report.userReadableUntil);expect(job.reportId).toBe("r1");expect(job.completedAt).toBe(report.finishedAt);expect(job.reviewStatus).toBe("needs_review");expect(job.reviewOutcome).toBe("needs_revision");
    expect(()=>parseJob({...job,finishedAt:report.finishedAt,userReadableUntil:"2027-02-28T00:00:00Z"},"s1")).toThrow(/报告期限/);
  });
  it("removes owner file URLs for effective expiry and pending deletion without changing complete",()=>{
    for(const patch of [{reportArchived:true},{deleteState:"pending"}]){
      const job=parseJob({id:"r1",studyId:"s1",number:7,query:"实际问题",days:30,status:"complete",createdAt:report.finishedAt,reportId:"r1",report:{html:"/api/research/studies/s1/jobs/r1/report.html"},...patch},"s1");expect(job.status).toBe("complete");expect(job.report).toBeUndefined();
    }
  });
  it("parses all generation states and preserves a failed question without inventing a report",()=>{
    for(const status of ["queued","running","failed","complete"]){const row=parseAdminRecord({id:"j1",userId:"a",studyId:"s1",number:2,query:"失败也保留的提问",days:30,status,createdAt:report.finishedAt,errorCode:"execution_interrupted"});expect(row.query).toBe("失败也保留的提问");expect(row.reportId).toBeUndefined();}
  });
  it("uses filter-bound cursors and UTC inclusive/exclusive times on dedicated read-only routes",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(json({jobs:[],next_cursor:"records-next"})).mockResolvedValueOnce(json({reports:[report],next_cursor:null}));vi.stubGlobal("fetch",fetcher);
    const api=new WorkbenchApi();await api.adminRecords({userId:"a",studyId:"s1",status:"failed",from:"2026-11-27T16:00:00Z",until:"2026-11-28T16:00:00Z"},"records-cursor");await api.adminReports({archive:"archived"});
    const first=new URL(fetcher.mock.calls[0][0],"https://site.example");expect(first.pathname).toBe("/api/admin/research/records");expect(Object.fromEntries(first.searchParams)).toMatchObject({user_id:"a",study_id:"s1",status:"failed",from:"2026-11-27T16:00:00Z",until:"2026-11-28T16:00:00Z",cursor:"records-cursor"});expect(fetcher.mock.calls.every(([,o])=>o.method==="GET")).toBe(true);
  });
  it("rejects owner, engine or external URLs in an admin format catalog",()=>{
    for(const html of ["/api/research/studies/s1/jobs/r1/report.html","https://engine.example/report.html","/api/admin/research/reports/other/report.html"]){expect(()=>parseAdminReport({...report,formats:{html}})).toThrow();}
    expect(parseAdminReport({...report,storage_key:"private",model_secret:"private"})).not.toHaveProperty("storage_key");
  });
  it("fetches only the explicitly selected admin format and checks exact MIME",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(new Response("PDF",{headers:{"content-type":"application/pdf"}})).mockResolvedValueOnce(new Response("unsafe",{headers:{"content-type":"application/pdf-suffix"}}));vi.stubGlobal("fetch",fetcher);
    const api=new WorkbenchApi();expect((await api.adminReportFile("r1","pdf")).size).toBe(3);await expect(api.adminReportFile("r1","pdf")).rejects.toMatchObject({code:"invalid_report_format"});expect(fetcher.mock.calls.every(([path])=>path==="/api/admin/research/reports/r1/report.pdf")).toBe(true);
  });
});
