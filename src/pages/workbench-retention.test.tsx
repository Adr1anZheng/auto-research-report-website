// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deadlineReached, useReportDeadline } from "./workbench-retention";
const finished = Date.parse("2026-11-29T02:00:00Z");
const deadline = new Date(finished + 30 * 24 * 60 * 60 * 1000).toISOString();
function ReadAccess({ until = deadline, enforce = true }: { until?: string; enforce?: boolean }) {
  return <p>{useReportDeadline(until, enforce) ? "expired" : "readable"}</p>;
}
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-29T00:00:00Z")); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe("report online reading deadline", () => {
  it("ends owner access exactly at the supplied 30-day deadline, independent of maintenance", () => {
    expect(deadlineReached(deadline, finished + 30 * 86400000 - 1)).toBe(false);
    expect(deadlineReached(deadline, finished + 30 * 86400000)).toBe(true);
    expect(deadlineReached(deadline, finished + 180 * 86400000)).toBe(true);
    expect(deadlineReached(undefined, finished)).toBe(true);
    expect(deadlineReached("invalid", finished)).toBe(true);
  });
  it("expires an open reader and does not recompute its deadline from the current date", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(Date.parse(deadline) - 1)); render(<ReadAccess />);
    expect(screen.getByText("readable")).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.getByText("expired")).toBeTruthy();
  });
  it("does not overflow a 30-day browser timeout into immediate expiry", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(finished)); render(<ReadAccess />);
    await act(async () => { await vi.advanceTimersByTimeAsync(2147483647); }); expect(screen.getByText("readable")).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(30 * 86400000 - 2147483647); }); expect(screen.getByText("expired")).toBeTruthy();
  });
  it("applies changed deadlines but leaves server-authorized admin reading unaffected by owner expiry", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(Date.parse(deadline) + 1));
    const view=render(<ReadAccess enforce={false} />); expect(screen.getByText("readable")).toBeTruthy();
    view.rerender(<ReadAccess enforce />); expect(screen.getByText("expired")).toBeTruthy();
    view.rerender(<ReadAccess until="2099-01-01T00:00:00Z" enforce />); expect(screen.getByText("readable")).toBeTruthy();
  });
});
