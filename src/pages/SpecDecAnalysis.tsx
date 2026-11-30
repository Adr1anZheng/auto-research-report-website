import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { specDecProblems, specDecBaselineSources, type SpecDecEvidence, type SpecDecProblem } from "./specdec-analysis";
import "./specdec-analysis.css";

export type EvidenceFilter = "all" | "paper" | "pr";
type Entry = { problem: SpecDecProblem; card: SpecDecEvidence };

const allEntries: Entry[] = specDecProblems.flatMap(problem => problem.evidence.map(card => ({ problem, card })));
const cardId = (card: SpecDecEvidence) => card.id ?? card.href;

export function findSpecDecEntry(problemId: string | null, id: string | null): Entry | undefined {
  if (!id) return undefined;
  return allEntries.find(entry => entry.problem.id === problemId && cardId(entry.card) === id)
    ?? allEntries.find(entry => cardId(entry.card) === id);
}

export function filterSpecDecProblems(kind: EvidenceFilter, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return specDecProblems.map(problem => {
    const context = [problem.id, problem.title, problem.background, problem.limitations, problem.opportunity,
      ...(specDecBaselineSources[problem.id] ?? []).flatMap(source => [source.title, source.note])].join(" ");
    const evidence = problem.evidence.filter(card => {
      const haystack = [context, cardId(card), card.title, card.fullTitle, card.summary, card.problem, card.method,
        card.outcome, card.locator, card.venue, card.repository, card.status, card.readDepth, ...(card.authors ?? [])].join(" ").toLowerCase();
      return (kind === "all" || card.kind === kind) && terms.every(term => haystack.includes(term));
    });
    return { problem, evidence };
  }).filter(row => row.evidence.length > 0);
}

function referencedParagraph(body: string, cards: SpecDecEvidence[]): ReactNode[] {
  const refs = cards.flatMap(card => {
    const aliases = card.kind === "paper" ? [card.title, card.id?.replace(/^paper:/, "")]
      : [card.number ? "#" + card.number : card.title.match(/#\d+/)?.[0]];
    return aliases.filter((label): label is string => Boolean(label)).map(label => ({ label, href: card.href }));
  }).sort((a, b) => b.label.length - a.label.length);
  const output: ReactNode[] = [];
  let cursor = 0;
  while (cursor < body.length) {
    let selected: (typeof refs)[number] | undefined;
    let offset = body.length;
    for (const ref of refs) {
      // Bare PR numbers are linked only if unambiguous within this problem.
      if (ref.label.startsWith("#") && refs.some(other => other.label === ref.label && other.href !== ref.href)) continue;
      let next = body.indexOf(ref.label, cursor);
      while (next >= 0 && ref.label.startsWith("#") && /[0-9]/.test(body[next + ref.label.length] || "")) next = body.indexOf(ref.label, next + ref.label.length);
      if (next >= 0 && next < offset) { offset = next; selected = ref; }
    }
    if (!selected) { output.push(body.slice(cursor)); break; }
    if (offset > cursor) output.push(body.slice(cursor, offset));
    output.push(<a key={offset} href={selected.href} target="_blank" rel="noreferrer">{selected.label}</a>);
    cursor = offset + selected.label.length;
  }
  return output;
}

function EvidenceMeta({ card }: { card: SpecDecEvidence }) {
  return <span className="sd-card-meta">
    <span>{card.kind === "paper" ? "论文" : "工程 PR"}</span>
    {card.venue && <span>{card.venue}</span>}
    {card.status && <span data-status={card.status}>{card.status}</span>}
  </span>;
}

function EvidenceDialog({ entry, scope, setScope, previous, next, onSelect, onClose }: {
  entry: Entry; scope: "problem" | "all"; setScope: (value: "problem" | "all") => void;
  previous?: Entry; next?: Entry; onSelect: (entry: Entry) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => { if (node?.open) node.close(); };
  }, []);
  const { card, problem } = entry;
  return <dialog ref={dialog} className="sd-evidence-dialog" aria-labelledby="sd-evidence-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="sd-dialog-inner">
      <header className="sd-dialog-header">
        <div><p className="sd-dialog-context">{problem.title}</p><EvidenceMeta card={card}/><h2 id="sd-evidence-title">{card.title}</h2>
          {card.fullTitle && card.fullTitle !== card.title && <p>{card.fullTitle}</p>}
          {card.authors?.length ? <p className="sd-card-authors">{card.authors.join("、")}</p> : null}
        </div>
        <button type="button" onClick={onClose} aria-label="关闭证据详情">关闭 ×</button>
      </header>
      <p className="sd-dialog-summary">{card.summary}</p>
      <div className="sd-card-detail">
        {([["问题", card.problem], ["优化方法", card.method], ["收益与边界", card.outcome]] as const).map(([label, body]) =>
          <section key={label}><h3>{label}</h3><p>{body}</p></section>)}
        <footer><span>证据定位：{card.locator}</span>{card.checkedAt && <span>状态核查：{card.checkedAt}</span>}
          <a href={card.href} target="_blank" rel="noreferrer">查看原始来源 ↗</a>
        </footer>
      </div>
      <nav className="sd-dialog-nav" aria-label="证据连续阅读">
        <div role="group" aria-label="阅读范围">
          <button type="button" aria-pressed={scope === "problem"} onClick={() => setScope("problem")}>当前问题</button>
          <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>全专题</button>
        </div>
        <div><button type="button" disabled={!previous} onClick={() => previous && onSelect(previous)}>← 上一张</button>
          <button type="button" disabled={!next} onClick={() => next && onSelect(next)}>下一张 →</button></div>
      </nav>
    </div>
  </dialog>;
}

export default function SpecDecAnalysis() {
  const [params, setParams] = useSearchParams();
  const [kind, setKind] = useState<EvidenceFilter>("all");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"problem" | "all">("problem");
  const rows = filterSpecDecProblems(kind, query);
  const active = findSpecDecEntry(params.get("problem"), params.get("card"));
  const problemId = active?.problem.id ?? params.get("problem");
  const unique = new Map(allEntries.map(entry => [cardId(entry.card), entry.card]));
  const cards = [...unique.values()];
  const paperCount = cards.filter(card => card.kind === "paper").length;
  const prCount = cards.filter(card => card.kind === "pr").length;
  const visible = rows.reduce((sum, row) => sum + row.evidence.length, 0);
  const sequence = scope === "problem" && active ? allEntries.filter(entry => entry.problem.id === active.problem.id) : allEntries;
  const position = active ? sequence.findIndex(entry => entry.problem.id === active.problem.id && cardId(entry.card) === cardId(active.card)) : -1;

  useEffect(() => {
    if (!active && problemId) document.getElementById("sd-problem-" + problemId)?.scrollIntoView({ block: "start" });
  }, [problemId, active]);
  function selectEntry(entry: Entry) {
    const next = new URLSearchParams(params);
    next.set("view", "analysis"); next.set("problem", entry.problem.id); next.set("card", cardId(entry.card));
    setParams(next, { replace: true });
  }
  function closeEntry() {
    const next = new URLSearchParams(params); next.delete("card");
    if (active) next.set("problem", active.problem.id);
    setParams(next, { replace: true });
  }
  function jump(problem: SpecDecProblem) {
    setKind("all"); setQuery("");
    const next = new URLSearchParams(params);
    next.set("view", "analysis"); next.set("problem", problem.id); next.delete("card");
    setParams(next, { replace: true });
    window.requestAnimationFrame(() => document.getElementById("sd-problem-" + problem.id)?.scrollIntoView({ block: "start" }));
  }

  return <article className="specdec-analysis">
    <header className="sd-analysis-intro">
      <p className="specdec-guide-eyebrow">PROBLEM-DRIVEN RESEARCH</p>
      <h2>从推测解码的真实系统瓶颈寻找研究机会</h2>
      <p>围绕候选生成、验证、状态管理与服务负载，分析已有方法的适用范围及仍待解决的系统问题。</p>
      <p className="sd-analysis-count">{specDecProblems.length} 个研究问题 · {paperCount} 篇独立论文 · {prCount} 条独立 PR · {allEntries.length} 次资源关联 · 2026-11-30</p>
    </header>
    <nav className="sd-analysis-jump" aria-label="研究问题导航">{specDecProblems.map((problem, index) =>
      <button key={problem.id} type="button" aria-current={problemId === problem.id ? "location" : undefined} onClick={() => jump(problem)}>{String(index + 1).padStart(2, "0")} · {problem.title}</button>)}</nav>
    <div className="sd-analysis-filter">
      <div role="group" aria-label="证据类型">{(["all", "paper", "pr"] as const).map(value =>
        <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>{value === "all" ? "全部" : value === "paper" ? "论文" : "工程 PR"}</button>)}</div>
      <input type="search" aria-label="搜索研究问题与证据" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索问题、方法、作者、PR 编号"/>
      {query && <button type="button" onClick={() => setQuery("")}>清空</button>}
    </div>
    <p role="status" className="sd-filter-count">显示 {rows.length} 个问题 · {visible} 次资源关联</p>
    {rows.length === 0 && <button type="button" onClick={() => { setKind("all"); setQuery(""); }}>没有匹配结果，重置筛选</button>}
    {rows.map(({ problem, evidence }) => <section key={problem.id} id={"sd-problem-" + problem.id} className="sd-analysis-problem" aria-labelledby={"sd-heading-" + problem.id}>
      <h2 id={"sd-heading-" + problem.id}><span>{String(specDecProblems.indexOf(problem) + 1).padStart(2, "0")}</span> {problem.title}</h2>
      <div className="sd-analysis-gap">{([["背景（痛点与场景）", problem.background], ["相关工作与现有局限", problem.limitations], ["研究机会", problem.opportunity]] as const).map(([title, body], index) =>
        <div key={title}><p className="specdec-guide-eyebrow">0{index + 1}</p><h3>{title}</h3>{body.split("\n\n").map((paragraph, i) => <p key={i}>{referencedParagraph(paragraph, problem.evidence)}</p>)}</div>)}</div>
      {problem.id === "history" && <p><Link to="/group-mods/diffspec?view=compare">相关 MOD：DiffSpec ↗</Link></p>}
      <details className="sd-baselines"><summary>官方文档与公开实现（{specDecBaselineSources[problem.id]?.length ?? 0}）</summary>
        {(specDecBaselineSources[problem.id] ?? []).map(source => <div key={source.href}><a href={source.href} target="_blank" rel="noreferrer">{source.title} ↗</a><p>{source.note}</p></div>)}
      </details>
      {(["paper", "pr"] as const).map(value => {
        const group = evidence.filter(card => card.kind === value);
        return group.length > 0 && <div key={value} className="sd-analysis-evidence">
          <h3>{value === "paper" ? "相关论文" : "社区工程 PR"} · {group.length}</h3>
          <div className="sd-analysis-cards">{group.map(card => <article key={cardId(card)} className="sd-evidence-card">
            <button type="button" className="sd-evidence-open" aria-haspopup="dialog" onClick={() => selectEntry({ problem, card })}>
              <EvidenceMeta card={card}/><strong>{card.title}</strong>
              {card.authors?.length ? <span className="sd-card-authors">{card.authors.slice(0, 3).join("、")}{card.authors.length > 3 ? " 等" : ""}</span> : null}
              <span>{card.summary}</span><span className="sd-card-open-label">完整分析 ↗</span>
            </button>
            <a href={card.href} target="_blank" rel="noreferrer" className="sd-card-source">原始来源 ↗</a>
          </article>)}</div>
        </div>;
      })}
    </section>)}
    <footer className="sd-analysis-archive"><Link to={{search:"view=paper"}}>学术综述</Link><Link to={{search:"view=report"}}>社区报告档案</Link></footer>
    {active && <EvidenceDialog entry={active} scope={scope} setScope={setScope} previous={sequence[position - 1]} next={sequence[position + 1]} onSelect={selectEntry} onClose={closeEntry}/>}
  </article>;
}
