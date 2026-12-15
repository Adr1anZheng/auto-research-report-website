import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { CircleCheck, Flag, Link2, MessageSquareText, NotebookPen, Quote, Sparkles, X } from "lucide-react";
import { useWorkbenchSession } from "./WorkbenchSession";
import { loginRouteFor } from "./workbench-navigation";
import { publicSelectionPath, type PublicSelection } from "./public-content-source";
import { FeedbackSubmission } from "./SelectionFeedback";
import { useAgentSelection } from "./AgentSelectionContext";
import type { WorkbenchApi } from "./workbench-api";
import { WorkbenchNotesApi } from "./workbench-notes-api";
import { buildPublicNoteUpsert, checkPublicNoteSize, explainNotesError, newPublicNoteId, receiptProblem } from "./public-notes-model";
import { TopicCommentForm } from "./WorkbenchTopicCommentForm";
import { NoteBody, NoteField } from "./WorkbenchNoteField";
import "./workbench-topic-selection.css";

interface Props {
  range: Range;
  selection: PublicSelection | null;
  message: string;
  onDismiss: () => void;
  onCopy: () => void;
  canNote?: boolean;
  threadOnly?: boolean;
}

type Mode = "ask" | "comment" | "feedback" | "note";
const prompts = [
  ["通俗解释", "请用通俗的话解释选中这段话的意思。"],
  ["举个例子", "能举一个具体的推理场景，说明这段话的意思吗？"],
  ["适用条件", "这里提到的做法在什么条件下有效？哪些场景下收益有限？"],
] as const;

function QuoteNote({ selection, api, visible }: { selection: PublicSelection; api: WorkbenchApi; visible: boolean }) {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note] = useState(() => ({ externalNoteId: newPublicNoteId(), createdAt: new Date().toISOString() }));
  const version = useRef(1);
  const attempt = useRef<{ key: string; updatedAt: string; body: string } | undefined>(undefined);
  const request = useRef<AbortController | undefined>(undefined);
  useLayoutEffect(() => () => request.current?.abort(), []);

  async function save() {
    const body = text.trim();
    if (busy || request.current || !body) return;
    if (attempt.current?.body !== body) {
      attempt.current = { body, key: crypto.randomUUID(), updatedAt: new Date().toISOString() };
    }
    const event = buildPublicNoteUpsert({
      ...note, version: version.current, updatedAt: attempt.current.updatedAt,
      target: selection.target, highlightText: selection.highlightText,
      draft: { noteMarkdown: body, tags: [], color: "yellow" },
    });
    const issue = Array.from(body).length > 50000 ? "笔记正文不得超过 50000 字。" : checkPublicNoteSize(event);
    if (issue) { setError(issue); return; }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError("");
    try {
      const receipt = await new WorkbenchNotesApi(api).upsertItem(event, {
        idempotencyKey: attempt.current.key, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const problem = receiptProblem(receipt);
      if (problem) { setError(problem); return; }
      if (!["applied", "duplicate"].includes(receipt.status) || receipt.externalNoteId !== event.externalNoteId ||
          receipt.version !== event.version || receipt.sourceApp !== event.sourceApp) {
        setError("未能核对笔记回执，请稍后重试。"); return;
      }
      version.current++;
      attempt.current = undefined;
      setSaved(true);
      window.dispatchEvent(new Event("public-notes-changed"));
    } catch (e) {
      if (!controller.signal.aborted) setError(explainNotesError(e));
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  if (saved) return <><NoteBody text={text} className="wb-note-saved" /><div className="topic-quote-result"><CircleCheck size={17} aria-hidden />
    <span role="status">笔记已保存，仅自己可见</span>
    <button type="button" onClick={() => setSaved(false)}>继续编辑</button>
  </div></>;
  return <form onSubmit={event => { event.preventDefault(); void save(); }}>
    <NoteField label="笔记内容" focus={visible} value={text} disabled={busy} onChange={setText} />
    <footer><span>仅自己可见</span><button type="submit" disabled={busy || !text.trim()}>{busy ? "正在保存…" : "保存笔记"}</button></footer>
    {error && <p role="alert">{error}</p>}
  </form>;
}

// Render outside the article so buttons never change the projection used by
// feedback, notes or copied links. Stay inside the top layer for modal readers.
export default function WorkbenchTopicSelection({ range, selection, message, onDismiss, onCopy, canNote, threadOnly }: Props) {
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<Mode | undefined>(threadOnly ? "comment" : undefined);
  const [noteOpened, setNoteOpened] = useState(false);
  const [feedbackOpened, setFeedbackOpened] = useState(false);
  const [question, setQuestion] = useState("");
  const questionField = useRef<HTMLTextAreaElement>(null);
  const assistant = useAgentSelection();
  const open = !!editor;
  function collapse() {
    setEditor(undefined);
    trigger.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (editor === "ask") questionField.current?.focus({ preventScroll: true });
  }, [editor]);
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
      if (open && !threadOnly) collapse(); else dismiss.current();
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && panel.current?.contains(event.target)) return;
      if (open && !threadOnly && !(event.target instanceof Element && event.target.closest("[data-topic-comment]"))) setEditor(undefined);
      else dismiss.current();
    }
    document.addEventListener("keydown", close, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("keydown", close, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [open, threadOnly]);

  const switchTo = (mode: Mode, button: HTMLButtonElement) => {
    trigger.current = button;
    if (mode === "note") setNoteOpened(true);
    if (mode === "feedback") setFeedbackOpened(true);
    setEditor(mode);
  };
  return createPortal(<aside ref={panel} className="topic-quote" data-selection-ignore="true"
    data-expanded={open} aria-label="专题选文" onKeyUp={e => e.stopPropagation()}
    onKeyDown={event => {
      if (event.target instanceof HTMLTextAreaElement && !event.nativeEvent.isComposing &&
          event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.target.form?.requestSubmit();
      }
    }}>
    {threadOnly ? <div className="topic-quote-bar topic-thread-heading">
      <MessageSquareText size={16} aria-hidden /> 选文讨论
      <button type="button" aria-label="关闭讨论" onClick={onDismiss}><X size={16} aria-hidden /></button>
    </div> : <div className="topic-quote-bar" role="group" aria-label="选文操作">
      {selection ? <>
        {assistant && <button type="button" aria-pressed={editor === "ask"} onClick={e => switchTo("ask", e.currentTarget)}>
          <Sparkles size={16} aria-hidden />问 AI</button>}
        <button type="button" aria-pressed={editor === "comment"} onClick={e => switchTo("comment", e.currentTarget)}>
          <MessageSquareText size={16} aria-hidden />添加评论</button>
        <button type="button" aria-pressed={editor === "feedback"} onClick={e => switchTo("feedback", e.currentTarget)}>
          <Flag size={16} aria-hidden />反馈问题</button>
        {canNote && <button type="button" aria-pressed={editor === "note"} onClick={e => switchTo("note", e.currentTarget)}>
          <NotebookPen size={16} aria-hidden />记笔记</button>}
        <button type="button" className="quote-copy" aria-label="复制选文链接" title="复制选文链接" onClick={onCopy}>
          <Link2 size={16} aria-hidden /></button>
      </> : <span role="status">正在核对选文…</span>}
      {open ? <button type="button" onClick={collapse}>收起</button>
        : <button type="button" aria-label="清除选文" onClick={onDismiss}><X size={16} aria-hidden /></button>}
    </div>}
    {message && <p role="status">{message}</p>}
    {selection && <div className="topic-quote-editor" hidden={!open}>
      <div hidden={editor !== "comment"}>
        <TopicCommentForm selection={selection} visible={editor === "comment"} />
      </div>
      {threadOnly ? null : !state?.session || !member ? <Link to={loginRouteFor(publicSelectionPath(selection.target))}>登录后使用</Link>
        : member.role === "viewer" || member.read_only ? <p>当前账号仅可查看。</p>
        : <>
          {assistant && <form hidden={editor !== "ask"} onSubmit={event => {
            event.preventDefault();
            if (!question.trim() || state.checking || state.validating || state.checkError) return;
            assistant.openSelection({
              id: `public:${crypto.randomUUID()}`, kind: "public_selection", label: "专题选文",
              dailyReportId: selection.target.dailyReportId, anchor: selection.target.anchor,
            }, selection.highlightText, question.trim());
            onDismiss();
          }}>
            <blockquote><Quote size={14} aria-hidden /><span>{selection.highlightText}</span></blockquote>
            {(!question.trim() || prompts.some(([, text]) => text === question)) && <div role="group" aria-label="选文快捷提问">
              {prompts.map(([label, text]) => <button key={label} type="button" onClick={() => {
                setQuestion(text); questionField.current?.focus({ preventScroll: true });
              }}>{label}</button>)}
            </div>}
            <textarea ref={questionField} rows={2} maxLength={4000} aria-label="向小马 AI 提问"
              placeholder="关于这段话，问小马 AI…" value={question} onChange={e => setQuestion(e.target.value)} />
            <footer><span>将附上选文</span><button type="submit" disabled={!question.trim() || state.checking || state.validating || !!state.checkError}>发送给小马</button></footer>
          </form>}
          {canNote && noteOpened && <div hidden={editor !== "note"}>
            <QuoteNote api={state.api} selection={selection} visible={editor === "note"} />
          </div>}
          {feedbackOpened && <div hidden={editor !== "feedback"}>
            <FeedbackSubmission compact api={state.api} owner={member.user_id} selection={selection} />
          </div>}
        </>}
    </div>}
  </aside>, host);
}
