import { ArrowLeft } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import "./topic-frame.css";
import "./topic-skeleton.css";

function Lines() {
  return <div aria-hidden="true" className="topic-skeleton-lines">
    <span /><span /><span /><span />
  </div>;
}

export default function TopicSkeleton({ directory = false }: { directory?: boolean }) {
  const { pathname, state } = useLocation();
  // A card title is safe to show immediately. Only the live index can authorize the reader.
  const title = state?.topicPath === pathname && typeof state.topicTitle === "string" ? state.topicTitle : null;
  if (directory) return (
    <div className="topic-skeleton topic-skeleton-directory" data-selection-ignore="true" aria-busy="true" aria-label="技术专题" role="status">
      <h1>技术专题</h1>
      <Lines /><Lines /><Lines /><Lines />
    </div>
  );
  return (
    <div className="topic-detail topic-skeleton" data-selection-ignore="true">
      <Link className="topic-back" to="/topics"><ArrowLeft size={16} aria-hidden="true" /> 专题目录</Link>
      <div aria-busy="true" aria-label="专题内容" role="status">
        <header className="topic-skeleton-header">
          <p className="topic-detail-kicker">技术专题</p>
          {title ? <h1>{title}</h1> : <div className="topic-skeleton-heading" aria-hidden="true"><span className="topic-skeleton-title" /></div>}
          <p className="topic-detail-subtitle"><span className="topic-skeleton-description" /></p>
        </header>
        <div className="topic-skeleton-tabs" aria-hidden="true"><span /><span /><span /></div>
        <Lines /><Lines />
      </div>
    </div>
  );
}
