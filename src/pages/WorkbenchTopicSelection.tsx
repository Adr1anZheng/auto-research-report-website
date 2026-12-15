import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Link2, MessageSquareText, NotebookPen, X } from "lucide-react";
import { useWorkbenchSession } from "./WorkbenchSession";
import { loginRouteFor } from "./workbench-navigation";
import { publicSelectionPath, type PublicSelection } from "./public-content-source";
import { FeedbackSubmission } from "./SelectionFeedback";
import PublicSelectionAIAction from "./PublicSelectionAIAction";
import "./workbench-topic-selection.css";

interface Props {
  range: Range;
  selection: PublicSelection | null;
  message: string;
  onDismiss: () => void;
  onCopy: () => void;
  onNote?: () => void;
}

// Render outside the article so buttons never change the projection used by
// feedback, notes or copied links. Stay inside the top layer for modal readers.
export default function WorkbenchTopicSelection({ range, selection, message, onDismiss, onCopy, onNote }: Props) {
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<"closed" | "open" | "collapsed">("closed");
  const open = editor === "open";
  const state = useWorkbenchSession();
  const member = state?.session?.member;
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const parent = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer as Element : range.startContainer.parentElement;
  const host = parent?.closest("dialog[open]") ?? document.body;

  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const viewport = window.visualViewport;
    function place() {
      if (!node || !range.startContainer.isConnected) return;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0, left = viewport?.offsetLeft ?? 0;
      const mobile = width <= 600 || window.matchMedia?.("(pointer: coarse)").matches;
      const box = range.getBoundingClientRect?.();
      node.style.maxHeight = Math.max(0, height - 24) + "px";
      node.style.maxWidth = Math.max(0, width - 16) + "px";
      const size = node.getBoundingClientRect();
      let x = left + (width - size.width) / 2;
      let y = top + height - size.height - 12;
      if (!mobile && box?.height) {
        x = Math.max(left + 8, Math.min(box.left + (box.width - size.width) / 2, left + width - size.width - 8));
        const above = box.top - size.height - 10;
        if (box.bottom + 10 <= y) y = box.bottom + 10;
        else if (above >= top + 8) y = above;
        y = Math.max(top + 8, y);
      }
      node.style.left = x + "px";
      node.style.top = y + "px";
    }
    place();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    observer?.observe(node);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [range, host, open]);

  useLayoutEffect(() => {
    if (typeof Highlight === "undefined" || !CSS.highlights) return;
    const highlight = new Highlight(range);
    CSS.highlights.set("topic-quote", highlight);
    return () => {
      if (CSS.highlights.get("topic-quote") === highlight) CSS.highlights.delete("topic-quote");
    };
  }, [range]);

  useLayoutEffect(() => {
    function close(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      if (open) {
        setEditor("collapsed");
        trigger.current?.focus({ preventScroll: true });
      } else dismiss.current();
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && panel.current?.contains(event.target)) return;
      if (open) setEditor("collapsed");
      else dismiss.current();
    }
    document.addEventListener("keydown", close, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("keydown", close, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [open]);

  return createPortal(<aside ref={panel} className="topic-quote" data-selection-ignore="true"
    data-expanded={open} aria-label="专题选文" onKeyUp={e => e.stopPropagation()}>
    <div className="topic-quote-bar">
      {selection ? <>
        <PublicSelectionAIAction compact selection={selection} onPrepared={onDismiss} />
        <button ref={trigger} type="button" aria-expanded={open} onClick={() => setEditor(open ? "collapsed" : "open")}>
          <MessageSquareText size={16} aria-hidden />反馈
        </button>
        {onNote && <button type="button" onClick={() => { onNote(); onDismiss(); }}>
          <NotebookPen size={16} aria-hidden />笔记
        </button>}
        <button type="button" aria-label="复制选文链接" title="复制选文链接" onClick={onCopy}>
          <Link2 size={17} aria-hidden />
        </button>
      </> : <span role="status">正在核对选文…</span>}
      <button type="button" aria-label="清除选文" onClick={onDismiss}><X size={16} aria-hidden /></button>
    </div>
    {message && <p role="status">{message}</p>}
    {selection && editor !== "closed" && <div className="topic-quote-editor" hidden={!open}>
      <blockquote>{selection.highlightText}</blockquote>
      {!state?.session || !member ? <Link to={loginRouteFor(publicSelectionPath(selection.target))}>登录后反馈</Link>
        : member.role === "viewer" || member.read_only ? <p>当前账号仅可查看。</p>
        : <FeedbackSubmission compact api={state.api} owner={member.user_id} selection={selection} />}
    </div>}
  </aside>, host);
}
