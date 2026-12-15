import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageCircle, MessageCircleOff } from "lucide-react";
import { sourceIdentity, resolvePublicSelection, type PublicSource, type PublicProjection, type PublicSelection } from "./public-content-source";
import { textNodesRange, type NoteMarkSegment } from "./public-selection-range";
import WorkbenchTopicSelection from "./WorkbenchTopicSelection";
import { useTopicThreads } from "./WorkbenchTopicCommentForm";

type Props = {
  container: HTMLElement;
  source: PublicSource;
  blocks: PublicProjection;
  segmentsFor: (selection: PublicSelection) => NoteMarkSegment[];
};

export default function WorkbenchTopicCommentMarks({ container, source, blocks, segmentsFor }: Props) {
  const identity = sourceIdentity(source);
  const threads = useTopicThreads(identity);
  const [hidden, setHidden] = useState(false);
  const [active, setActive] = useState<string>();
  const layer = useRef<HTMLDivElement>(null);
  const [revision, setRevision] = useState(0);

  useLayoutEffect(() => {
    if (!threads.length) return;
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; setRevision(n => n + 1); });
    };
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    observer?.observe(container);
    const mutations = new MutationObserver(records => {
      if (records.some(({ target }) => !layer.current?.contains(target) &&
        !(target instanceof Element ? target : target.parentElement)?.closest('[data-selection-ignore="true"]'))) schedule();
    });
    mutations.observe(container, { childList: true, subtree: true, characterData: true });
    document.addEventListener('toggle', schedule, true);
    window.addEventListener("resize", schedule);
    container.addEventListener("scroll", schedule, true);
    document.fonts?.addEventListener("loadingdone", schedule);
    return () => {
      observer?.disconnect();
      mutations.disconnect();
      document.removeEventListener('toggle', schedule, true);
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      container.removeEventListener("scroll", schedule, true);
      document.fonts?.removeEventListener("loadingdone", schedule);
    };
  }, [container, threads.length]);

  // Replay only a verified quote from this exact version. Overlay rectangles
  // keep the original text nodes intact for selection and private-note anchors.
  const marks = useMemo(() => {
    if (!layer.current || typeof Range.prototype.getClientRects !== "function") return [];
    const base = layer.current.getBoundingClientRect();
    const badges: { left: number; top: number; width: number }[] = [];
    return threads.flatMap(thread => {
      try {
        const selection = resolvePublicSelection(source, blocks, {dailyReportId: identity, anchor: thread.anchor});
        const parts = segmentsFor(selection);
        const ranges = parts.map(p => textNodesRange(p.nodes, p.start, p.end));
        const first = ranges[0], last = ranges.at(-1);
        if (!first || !last || ranges.some(r => !r)) return [];
        const rects = ranges.flatMap(r => Array.from(r!.getClientRects())).filter(r => r.height && r.width);
        if (!rects.length) return [];
        const range = first.cloneRange();
        range.setEnd(last.endContainer, last.endOffset);
        const line = rects.at(-1)!;
        const block = parts.at(-1)!.block;
        const width = thread.count < 10 ? 16 : thread.count < 100 ? 22 : 29;
        // Anchor at the last glyph, including when a quote wraps across lines.
        const top = line.top - base.top - 16;
        const maxLeft = Math.min(window.innerWidth - 4, base.right) - base.left - width;
        const end = Math.min(line.right - base.left - 2, maxLeft);
        let left = Math.max(0, end);
        for (let step = 1; step <= badges.length * 2; step++) {
          if (!badges.some(b => Math.abs(b.top - top) < 16 && left < b.left + b.width + 2 && left + width + 2 > b.left)) break;
          const offset = Math.ceil(step / 2) * 32;
          const next = end + (step % 2 ? offset : -offset);
          if (next >= 0 && next <= maxLeft) left = next;
        }
        badges.push({ left, top, width });
        return [{ thread, selection, range, block, top, left, width, lines: rects.map(rect => ({
          left: rect.left - base.left, top: rect.bottom - base.top - 1, width: rect.width,
        })) }];
      } catch { return []; }
    });
  }, [threads, identity, blocks, segmentsFor, revision, source.kind, source.id, source.version]);

  // Leave enough leading for a small superscript without inserting nodes
  // into the text or changing character offsets used by selection replay.
  useLayoutEffect(() => {
    if (hidden || !marks.length) return;
    const blocks = new Set(marks.map(mark => mark.block));
    for (const block of blocks) block.classList.add("topic-annotated");
    return () => { for (const block of blocks) block.classList.remove("topic-annotated"); };
  }, [marks, hidden]);

  useLayoutEffect(() => {
    if (hidden || !marks.length) return;
    function openAt(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest("button,a,input,textarea,[data-selection-ignore=true]")) return;
      if (!window.getSelection()?.isCollapsed) return;
      const match = marks.find(m => [...m.range.getClientRects()].some(r =>
        event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom + 3));
      if (match) setActive(match.thread.anchor);
    }
    container.addEventListener("click", openAt);
    return () => container.removeEventListener("click", openAt);
  }, [container, marks, hidden]);

  const selected = marks.find(m => m.thread.anchor === active);
  const host = container.closest("dialog[open]") ?? document.body;
  return <>
    <div ref={layer} className="topic-comment-marks" data-selection-ignore="true" data-topic-comment="">
      {!hidden && marks.map(({thread, selection, lines, top, left, width}) => <div key={thread.anchor}>
        {lines.map((rect, i) => <span className="topic-comment-line" key={i} style={rect} />)}
        <button type="button" className="topic-comment-count" aria-expanded={thread.anchor === active}
          aria-label={`查看 ${thread.count} 条评论：${selection.highlightText.slice(0, 32)}`} style={{ left, top, width }}
          onClick={() => setActive(thread.anchor === active ? undefined : thread.anchor)}>
          {thread.count > 99 ? "99+" : thread.count}
        </button>
      </div>)}
    </div>
    {!!marks.length && createPortal(<button type="button" data-selection-ignore="true"
      className="public-notes-tab topic-comments-toggle" aria-pressed={!hidden}
      title={hidden ? "显示评论" : "隐藏评论"} aria-label={hidden ? "显示评论" : "隐藏评论"}
      onClick={() => { setActive(undefined); setHidden(!hidden); }}>
      {hidden ? <MessageCircle size={15} aria-hidden/> : <MessageCircleOff size={15} aria-hidden/>}
      评论
    </button>, host)}
    {!hidden && selected && <WorkbenchTopicSelection key={selected.thread.anchor}
      range={selected.range} selection={selected.selection} message="" threadOnly
      onDismiss={() => setActive(undefined)} onCopy={() => {}} />}
  </>;
}
