// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./workbench-ui";
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe("confirmation keyboard containment", () => {
  it("traps idle focus cyclically, redirects outside focus, and restores background attributes and the opener", () => {
    const host = document.createElement("div"), outside = document.createElement("button");
    outside.textContent = "opener"; outside.setAttribute("aria-hidden", "false"); outside.setAttribute("inert", "original"); outside.inert = true;
    document.body.append(outside, host); outside.focus();
    const onCancel = vi.fn(), onConfirm = vi.fn();
    const view = render(<div><button>nested background</button><ConfirmDialog title="确认操作" onCancel={onCancel} onConfirm={onConfirm}><p>内容</p></ConfirmDialog></div>, { container: host });
    const dialog = screen.getByRole("dialog"), [first, last] = within(dialog).getAllByRole("button");
    expect(document.activeElement).toBe(first); expect(outside.inert).toBe(true); expect(outside.getAttribute("aria-hidden")).toBe("true");
    const nested = within(host).getByText("nested background"); expect(nested.getAttribute("inert")).toBe(""); expect(nested.getAttribute("aria-hidden")).toBe("true");
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true }); expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { key: "Tab" }); expect(document.activeElement).toBe(first);
    dialog.focus(); fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true }); expect(document.activeElement).toBe(last);
    outside.focus(); expect(document.activeElement).toBe(first);
    const escaped = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); first.dispatchEvent(escaped);
    expect(escaped.defaultPrevented).toBe(true); expect(onCancel).toHaveBeenCalledOnce();
    view.unmount(); expect(document.activeElement).toBe(outside); expect(outside.getAttribute("inert")).toBe("original"); expect(outside.getAttribute("aria-hidden")).toBe("false"); expect(outside.inert).toBe(true);
    outside.remove(); host.remove();
  });
  it("focuses the busy container, traps both Tab directions, blocks Escape, and refocuses controls when settled", () => {
    const onCancel = vi.fn(), onConfirm = vi.fn(), bubbled = vi.fn();
    const show = (busy: boolean) => <div onKeyDown={bubbled}><button>background</button><ConfirmDialog title="忙碌确认" busy={busy} onCancel={onCancel} onConfirm={onConfirm}>内容</ConfirmDialog></div>;
    const view = render(show(false)); const dialog = screen.getByRole("dialog"); view.rerender(show(true));
    expect(dialog.getAttribute("tabindex")).toBe("-1"); expect(dialog.getAttribute("aria-busy")).toBe("true"); expect(document.activeElement).toBe(dialog);
    expect(within(dialog).getAllByRole("button").every(button => (button as HTMLButtonElement).disabled)).toBe(true);
    for (const shiftKey of [false, true]) { const tab = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }); dialog.dispatchEvent(tab); expect(tab.defaultPrevented).toBe(true); expect(document.activeElement).toBe(dialog); }
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); dialog.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true); expect(onCancel).not.toHaveBeenCalled(); expect(onConfirm).not.toHaveBeenCalled();
    expect(bubbled.mock.calls.some(([event]) => event.key === "Escape")).toBe(false);
    screen.getByText("background").focus(); expect(document.activeElement).toBe(dialog);
    view.rerender(show(false)); expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "取消" }));
    view.unmount();
  });
  it("does not restore a disconnected opener", () => {
    const opener = document.createElement("button"); document.body.append(opener); opener.focus();
    const view = render(<ConfirmDialog title="确认" onCancel={() => {}} onConfirm={() => {}}>内容</ConfirmDialog>);
    const focus = vi.spyOn(opener, "focus"); opener.remove(); view.unmount(); expect(focus).not.toHaveBeenCalled();
  });
});
