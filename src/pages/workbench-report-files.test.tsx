// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkbenchError } from "./workbench-api";
import WorkbenchReportFiles, { type ReportFileReader } from "./WorkbenchReportFiles";
const now = Date.parse("2026-11-29T02:00:00Z"), deadline = new Date(now + 30 * 86400000).toISOString();
let reader: ReturnType<typeof vi.fn>;
let createUrl: ReturnType<typeof vi.fn<typeof URL.createObjectURL>>;
let revokeUrl: ReturnType<typeof vi.fn<typeof URL.revokeObjectURL>>;
const display = (props: Partial<Parameters<typeof WorkbenchReportFiles>[0]> = {}) => <WorkbenchReportFiles id="report-a" formats={["html","pdf","json"]} readFile={reader as ReportFileReader} readableUntil={deadline} available {...props}/>;
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now);
  reader=vi.fn(async()=>new Response("<h1>Controlled report</h1>",{headers:{"content-type":"text/html"}}).blob()); createUrl=vi.fn<typeof URL.createObjectURL>(()=>"blob:controlled");revokeUrl=vi.fn<typeof URL.revokeObjectURL>();
  vi.stubGlobal("URL",class extends URL {static createObjectURL=createUrl;static revokeObjectURL=revokeUrl;});
  vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();vi.useRealTimers();});
const settle=()=>act(async()=>{await Promise.resolve();await Promise.resolve();});
describe("single-format report reading with owner deadline",()=>{
  it("previews legacy UTF-8 HTML with an explicit charset and downloads the original blob",async()=>{
    const source="<p>受控 PRIVATE_RESULT</p>";
    const original=await new Response(source,{headers:{"content-type":"text/html"}}).blob();
    reader.mockResolvedValue(original);
    render(display());await settle();
    expect((createUrl.mock.calls[0][0] as Blob).type).toBe("text/html;charset=utf-8");
    fireEvent.click(screen.getByRole("button",{name:"下载 HTML"}));await settle();
    expect(createUrl.mock.calls.at(-1)?.[0]).toBe(original);
    expect(await original.text()).toBe(source);
  });
  it("opens only HTML and reads JSON or PDF only after explicit download",async()=>{
    render(display());await settle();expect(reader.mock.calls.map(call=>call[0])).toEqual(["html"]);expect(screen.getByTitle("当前报告预览")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"下载 JSON"}));await settle();expect(reader.mock.calls.map(call=>call[0])).toEqual(["html","json"]);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
  });
  it("clears an open preview, revokes its blob and removes downloads exactly at expiry",async()=>{
    vi.setSystemTime(Date.parse(deadline)-1);render(display({ actions: <button>返回本研究的报告与生成记录</button> }));await settle();expect(screen.getByTitle("当前报告预览")).toBeTruthy();
    await act(async()=>{await vi.advanceTimersByTimeAsync(1);});expect(screen.queryByTitle("当前报告预览")).toBeNull();expect(screen.queryByRole("button",{name:/下载/})).toBeNull();expect(revokeUrl).toHaveBeenCalledWith("blob:controlled");
    expect(screen.getByText(/报告已到期并存档/)).toBeTruthy();expect(screen.getByRole("button",{name:"返回本研究的报告与生成记录"})).toBeTruthy();
  });
  it("does not restore a late HTML response or finish an in-flight download after expiry",async()=>{
    const pending:((blob:Blob)=>void)[]=[];reader.mockImplementation(()=>new Promise<Blob>(done=>pending.push(done)));
    vi.setSystemTime(Date.parse(deadline)-1);render(display());fireEvent.click(screen.getByRole("button",{name:"下载 PDF"}));
    await act(async()=>{await vi.advanceTimersByTimeAsync(1);});await act(async()=>{pending.forEach(done=>done(new Blob(["late"])));});
    expect(createUrl).not.toHaveBeenCalled();expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();expect(screen.queryByTitle("当前报告预览")).toBeNull();
  });
  it("honors an authoritative archived response before the local clock reaches the cutoff",async()=>{
    render(display());await settle();expect(screen.getByTitle("当前报告预览")).toBeTruthy();
    reader.mockRejectedValueOnce(new WorkbenchError("报告已归档。","report_archived",410));fireEvent.click(screen.getByRole("button",{name:"下载 PDF"}));await settle();
    expect(screen.queryByTitle("当前报告预览")).toBeNull();expect(screen.queryByRole("button",{name:/下载/})).toBeNull();expect(screen.getByText(/报告已到期并存档/)).toBeTruthy();
  });
  it("does not carry an authoritative expiry into another report's reader", async () => {
    reader.mockRejectedValueOnce(new WorkbenchError("报告已归档。", "report_archived", 410));
    const view = render(display()); await settle(); expect(screen.queryByTitle("当前报告预览")).toBeNull();
    view.rerender(display({ id: "report-b" })); await settle();
    expect(screen.getByTitle("当前报告预览")).toBeTruthy();
    expect(reader.mock.calls.map(call => call[0])).toEqual(["html", "html"]);
  });
  it("does not read missing or expired owner deadlines, but allows explicit admin catalog reading",async()=>{
    const view=render(display({readableUntil:undefined}));await settle();expect(reader).not.toHaveBeenCalled();
    view.rerender(display({readableUntil:"2020-01-01T00:00:00Z",enforceDeadline:false}));await settle();expect(reader).toHaveBeenCalledOnce();expect(screen.getByTitle("当前报告预览")).toBeTruthy();
  });
  it("discards a previous report's late response after switching or unmounting",async()=>{
    let resolve!:(value:Blob)=>void;reader.mockImplementationOnce(()=>new Promise<Blob>(done=>resolve=done));
    const view=render(display());await settle();view.rerender(display({id:"report-b"}));await settle();expect(createUrl).toHaveBeenCalledOnce();
    await act(async()=>{resolve(new Blob(["report-a late"]));});expect(createUrl).toHaveBeenCalledOnce();view.unmount();expect(revokeUrl).toHaveBeenCalled();
  });
  it("clears previews and cancels pending reads once catalog reading is revoked",async()=>{
    const view=render(display());await settle();view.rerender(display({readAllowed:false}));await settle();expect(screen.queryByTitle("当前报告预览")).toBeNull();expect(screen.queryByRole("button",{name:/下载/})).toBeNull();expect(revokeUrl).toHaveBeenCalled();
  });
});
