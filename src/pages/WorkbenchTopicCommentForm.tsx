import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Quote, Users } from "lucide-react";
import { useWorkbenchSession } from "./WorkbenchSession";
import type { PublicSelection } from "./public-content-source";

const changed = "topic-comments-changed";
type Comment = { id: string; author: string; text: string; createdAt: string };
type Thread = { anchor: string; count: number };
type Page<T> = { items: T[]; next: string | null };

// Only fetch counts while reading. Fetch bodies on demand for the exact selection.
function useComments<T>(source: string, active: boolean, anchor?: string) {
  const api = useWorkbenchSession()?.api;
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState(false);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const older = useRef<() => void>(() => {});
  useEffect(() => {
    if (!active || !api) return;
    let request: AbortController | undefined;
    let cursor: string | null = null;
    const refresh = async (append = false) => {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      setLoading(true);
      try {
        const query = new URLSearchParams({ source });
        if (anchor) query.set("anchor", anchor);
        if (append && cursor) query.set("before", cursor);
        const result = await api.feedback<Page<T>>("topic-comments", "GET", undefined, undefined, query, controller.signal);
        if (controller.signal.aborted) return;
        if (!Array.isArray(result.items)) throw Error();
        cursor = result.next;
        setItems(old => append ? [...result.items, ...old] : result.items);
        setError(false);
        setNext(cursor);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    const reload = () => { void refresh(); };
    older.current = () => { void refresh(true); };
    reload();
    window.addEventListener(changed, reload);
    window.addEventListener("focus", reload);
    return () => {
      request?.abort();
      window.removeEventListener(changed, reload);
      window.removeEventListener("focus", reload);
    };
  }, [source, active, api, anchor]);
  return { items, error, loading, more: next ? older.current : null };
}

export function useTopicThreads(source: string) {
  return useComments<Thread>(source, true).items;
}

export function TopicCommentForm({ selection, visible }: { selection: PublicSelection; visible: boolean }) {
  const { dailyReportId, anchor } = selection.target;
  const state = useWorkbenchSession();
  const member = state?.session?.member;
  const { items, error, more, loading } = useComments<Comment>(dailyReportId, visible && !!member, anchor);
  const attempt = useRef<{ key: string; text: string } | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    if (visible && !saving) field.current?.focus({ preventScroll: true });
  }, [visible, saving]);
  useLayoutEffect(() => {
    if (visible && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [visible, items.at(-1)?.id]);

  const enabled = state && member && member.role !== "viewer" && !member.read_only && !state?.checkError && !state?.checking && !state?.validating;
  async function submit() {
    if (!enabled || inFlight.current || !text.trim()) return;
    inFlight.current = true;
    setSaving(true); setFailed(false);
    try {
      const body = text.trim();
      if (attempt.current?.text !== body) attempt.current = { key: crypto.randomUUID(), text: body };
      const receipt = await state.api.feedback<{id: string}>("topic-comments", "POST", {
        source: dailyReportId, anchor, quote: selection.highlightText, text: body,
      }, attempt.current.key);
      if (!receipt.id) throw Error();
      attempt.current = null;
      setText("");
      window.dispatchEvent(new Event(changed));
    } catch { setFailed(true); }
    finally { inFlight.current = false; setSaving(false); }
  }
  if (!member) return <p>登录后参与讨论</p>;
  return <form className="topic-discussion" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <blockquote><Quote size={14} aria-hidden /><span>{selection.highlightText}</span></blockquote>
    {loading && !items.length && <p role="status">正在加载评论…</p>}
    {more && <button type="button" disabled={loading} onClick={more}>查看更早评论</button>}
    {items?.length ? <ol aria-label="选文评论" aria-live="polite" ref={list}>
      {items.map(item => <li key={item.id}>
        <div className="topic-avatar" aria-hidden>{item.author.slice(0, 1)}</div>
        <div><strong>{item.author}</strong><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("zh-CN", {month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})}</time>
          <p>{item.text}</p></div>
      </li>)}
    </ol> : null}
    {error && <p role="alert">评论加载失败，重新打开可重试。</p>}
    {enabled ? <>
      <textarea ref={field} rows={2} maxLength={2000} aria-label="评论内容" disabled={saving}
        placeholder={items?.length ? "回复这段讨论…" : "说说你对这段话的想法…"} value={text} onChange={event => setText(event.target.value)} />
      <footer><span><Users size={14} aria-hidden /> 署名发布 · 工作台成员可见</span>
        <button type="submit" disabled={!text.trim() || saving}>{saving ? "发送中…" : items?.length ? "回复" : "发表评论"}</button>
      </footer>
    </> : <p>当前仅可查看评论。</p>}
    {failed && <p role="alert">发送失败，内容已保留，请重试。</p>}
  </form>;
}
