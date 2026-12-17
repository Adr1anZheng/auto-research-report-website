import { ArrowUpRight } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { preloadTopicReader } from "./BrowserTopicPages";
import { Link } from "react-router-dom";
import { canPrefetch } from "./report-preview-data";

type Props = {
  title: string;
  description: string;
  path?: string;
  status?: string;
  summary?: ReactNode;
  detail?: ReactNode;
  repositories?: Readonly<Record<string, number>>;
  repositoryLabels?: Readonly<Record<string, string>>;
  sections?: readonly { label: string; search?: string }[];
};

const repositoryColors = ["topic-directory-vllm", "topic-directory-ascend", "topic-directory-paper", "topic-directory-blue"];

export default function TopicDirectoryCard({
  title, description, path, status = "技术专题", summary, detail, repositories,
  repositoryLabels = { vllm: "vLLM", "vllm-ascend": "vLLM Ascend" }, sections,
}: Props) {
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => cancel, [path]);
  const preload = () => { cancel(); if (path) preloadTopicReader(path); };
  const intent = {
    state: { topicPath: path, topicTitle: title },
    onFocus: preload,
    onPointerDown: preload,
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType !== "mouse" || !canPrefetch()) return;
      cancel();
      timer.current = window.setTimeout(preload, 100);
    },
    onPointerLeave: cancel,
  };
  const breakdown = repositories && Object.entries(repositoryLabels).map(([id, label], index) => ({
    id,
    label,
    count: repositories[id] ?? 0,
    color: repositoryColors[index % repositoryColors.length],
  }));
  if (breakdown && repositories) {
    for (const [id, count] of Object.entries(repositories)) {
      if (!Object.hasOwn(repositoryLabels, id) && count > 0) {
        breakdown.push({ id, label: id, count, color: "topic-directory-other" });
      }
    }
  }
  return (
    <li className="topic-directory-card">
      <div className="topic-directory-card-top">
        <span className="survey-status">{status}</span>
        {summary && <span className="topic-meta">{summary}</span>}
      </div>
      <h2>
        {path ? <Link to={path} {...intent}>{title} <ArrowUpRight size={16} aria-hidden="true" /></Link> : title}
      </h2>
      <div className="topic-directory-content">
        <p className="topic-directory-description">{description}</p>
        {detail && <p className="topic-directory-detail">{detail}</p>}
      </div>
      {breakdown && (
        <div className="topic-directory-evidence">
          <div className="topic-directory-ratio" aria-hidden="true">
            {breakdown.map(({ id, count, color }) => count > 0 && <span key={id} className={color} style={{ flex: count }} />)}
          </div>
          <div className="topic-directory-counts">
            {breakdown.map(({ id, label, count, color }) => <span key={id}><i className={color} /> {label} <strong>{count}</strong></span>)}
          </div>
        </div>
      )}
      {path && sections?.length ? (
        <div className="topic-section-links">
          {sections.map(({ label, search }) => (
            <Link key={search ?? ""} {...intent} to={{ pathname: path, search }}>{label}</Link>
          ))}
        </div>
      ) : null}
    </li>
  );
}
