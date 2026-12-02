import { PanelRightClose } from "lucide-react";
import type { Job, WorkbenchApi } from "./workbench-api";
import { Notice } from "./workbench-ui";
import WorkbenchReport from "./WorkbenchReport";
export default function WorkbenchReportPanel({ api, available, job, jobId, jobs = [], error, context, onClose, onSelect, onSource, onRetry, onCopy, deleted, returnLabel = "返回对话" }: {
  api: WorkbenchApi; available: boolean; job?: Job; jobId?: string; jobs?: Job[]; error?: string; context: string; onClose: () => void;
  onSelect?: (id: string) => void; onSource?: () => void; onRetry?: () => void; onCopy?: () => void; deleted?: boolean; returnLabel?: string;
}) {
  const options = [...jobs.filter(item => item.status === "complete"), ...(job && job.status === "complete" && !jobs.some(item => item.id === job.id) ? [job] : [])].sort((a,b) => b.number - a.number);
  return <aside className="wb-report-panel" aria-label="报告阅读">
    <header className="wb-report-panel-heading"><div><h2>报告阅读</h2><p className="wb-meta">{context}</p></div><button className="wb-icon-button" aria-label="收起报告" title="收起报告" onClick={onClose}><PanelRightClose size={19} aria-hidden="true" /></button></header>
    {onSelect && options.length > 0 && <div className="wb-report-selector"><label className="wb-sr-only" htmlFor="wb-report-select">当前对话的报告</label><select id="wb-report-select" value={options.some(item => item.id === jobId) ? jobId : ""} onChange={event => onSelect(event.target.value)}>{!options.some(item => item.id === jobId) && <option value="" disabled>选择一份报告</option>}{options.map(item => <option key={item.id} value={item.id}>报告 #{item.number} · {item.query}</option>)}</select></div>}
    <div className="wb-report-panel-body">
      {onSource && <button className="wb-source-conversation" onClick={onSource}>来源对话</button>}
      {deleted ? <Notice>报告删除已确认，内容不可再读。</Notice> : error ? <Notice error>{error}<button onClick={onRetry}>重新读取记录</button></Notice> : job ? <WorkbenchReport key={job.id} api={api} job={job} available={available} actions={<><button onClick={onClose}>{returnLabel}</button>{onCopy && <button onClick={onCopy}>复制报告链接</button>}</>} />
        : jobId ? <Notice>正在读取这份生成记录…</Notice> : <div className="wb-conversation-empty"><h3>尚未生成报告</h3><p>当前对话生成的报告会保留在这里。</p></div>}
    </div>
  </aside>;
}
