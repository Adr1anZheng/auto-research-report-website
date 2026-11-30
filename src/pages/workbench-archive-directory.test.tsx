// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkbenchArchiveDirectory, { type ArchiveDeletionEntry } from "./WorkbenchArchiveDirectory";
const entry: ArchiveDeletionEntry = { id:"report-a",studyId:"naturally-removed-study",studyName:"原研究甲",number:7,finishedAt:"2026-09-29T02:00:00Z",readableUntil:"2026-10-29T02:00:00Z",archivedAt:"2026-10-30T02:00:00Z",deleting:false };
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-29T00:00:00Z")); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe("minimal owner archive deletion directory", () => {
  it("retains stable deletion targets after parent history removal without exposing report content or URLs", () => {
    const onDelete=vi.fn();
    const extra={...entry,query:"private archived question",quality:{reason:"private quality"},report:{html:"/private/report.html"}};
    render(<WorkbenchArchiveDirectory entries={[extra,{...entry,id:"report-b",studyName:"原研究乙",number:12}]} hasMore={false} loading={false} available onRefresh={vi.fn()} onMore={vi.fn()} onDelete={onDelete} />);
    fireEvent.click(within(screen.getByTestId("archive-report-a")).getByRole("button",{name:/删除归档报告 #7/}));
    expect(onDelete).toHaveBeenCalledOnce(); expect(onDelete.mock.calls[0][0].id).toBe("report-a"); expect(onDelete.mock.calls[0][0].studyId).toBe("naturally-removed-study");
    expect(screen.queryByRole("link")).toBeNull(); expect(document.body.textContent).not.toMatch(/private archived question|private quality/); expect(document.querySelector('iframe')).toBeNull();
  });
  it("shows persistent purge as processing and never offers another deletion for that row", () => {
    const onDelete=vi.fn();render(<WorkbenchArchiveDirectory entries={[{...entry,deleting:true}]} hasMore={false} loading={false} available onRefresh={vi.fn()} onMore={vi.fn()} onDelete={onDelete} />);
    expect(screen.getByText("删除已确认，文件清理中")).toBeTruthy(); expect(screen.queryByRole("button",{name:/删除归档报告/})).toBeNull();expect(onDelete).not.toHaveBeenCalled();
  });
  it("keeps paging and refresh independent of deletion, and disables writes when unavailable", () => {
    const onMore=vi.fn(),onRefresh=vi.fn(),onDelete=vi.fn();render(<WorkbenchArchiveDirectory entries={[entry]} hasMore loading={false} available={false} onRefresh={onRefresh} onMore={onMore} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole("button",{name:/删除归档报告/}));fireEvent.click(screen.getByRole("button",{name:"加载更多归档报告"}));expect(onDelete).not.toHaveBeenCalled();expect(onMore).not.toHaveBeenCalled();
  });
});
