// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AllGenerationTable, ReportArchiveTable, type AdminGenerationRow } from "./WorkbenchResearchTables";
const base={id:"j1",studyId:"s1",ownerId:"a",githubLogin:"controlled-a",studyName:"研究甲",number:7,query:"保留范围中的真实提问",createdAt:"2026-11-28T00:00:00Z"};
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-29T00:00:00Z")); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe("read-only administration research views",()=>{
  it("shows all four generation states including a failed question without fabricating a report",()=>{
    const onRecord=vi.fn();const entries:AdminGenerationRow[]=[{...base,status:"queued"},{...base,id:"j2",status:"running",stage:"reviewing"},{...base,id:"j3",status:"failed",error:"受控失败原因"},{...base,id:"j4",status:"complete",reportId:"report-four"}];
    render(<AllGenerationTable entries={entries} available onRecord={onRecord}/>);
    expect(screen.getByText("排队中")).toBeTruthy();expect(screen.getByText("生成中")).toBeTruthy();expect(screen.getByText("生成失败")).toBeTruthy();expect(screen.getByText("已生成")).toBeTruthy();
    const failed=within(screen.getByTestId("admin-generation-j3"));expect(failed.getByText("保留范围中的真实提问")).toBeTruthy();expect(failed.getByText("受控失败原因")).toBeTruthy();expect(failed.queryByRole("button",{name:"查看报告"})).toBeNull();expect(failed.getAllByRole("button")).toHaveLength(1);expect(failed.getByRole("button",{name:"查看详情"})).toBeTruthy();
    fireEvent.click(failed.getByRole("button",{name:"查看详情"}));expect(onRecord).toHaveBeenLastCalledWith("j3");fireEvent.click(within(screen.getByTestId("admin-generation-j4")).getByRole("button",{name:"查看详情"}));expect(onRecord).toHaveBeenLastCalledWith("j4");expect(screen.getAllByRole("button",{name:"查看详情"})).toHaveLength(4);expect(screen.queryByRole("button",{name:/删除|重试|修改/})).toBeNull();
  });
  it("classifies a passed deadline as cold even before the maintenance mark, retaining admin read action",()=>{
    const onReport=vi.fn();render(<ReportArchiveTable entries={[{id:"r1",studyId:"s1",ownerId:"disabled-owner",number:7,query:"归档提问",finishedAt:"2026-09-01T00:00:00Z",readableUntil:"2026-10-01T00:00:00Z",archived:false,contentReady:true}]} available onReport={onReport}/>);
    expect(screen.getByText("冷存档")).toBeTruthy();fireEvent.click(screen.getByRole("button",{name:"查看报告"}));expect(onReport).toHaveBeenCalledWith("r1");expect(screen.queryByRole("button",{name:/删除|修改/})).toBeNull();
  });
  it("does not turn absent files or a missing deadline into a readable success",()=>{
    render(<ReportArchiveTable entries={[{id:"r1",studyId:"s1",ownerId:"a",number:1,query:"有目录但文件不可用",archived:false,contentReady:false}]} available onReport={vi.fn()}/>);
    expect(screen.getByText("期限未提供")).toBeTruthy();expect(screen.getByText("报告文件不可用")).toBeTruthy();expect(screen.queryByRole("button")).toBeNull();
  });
});
