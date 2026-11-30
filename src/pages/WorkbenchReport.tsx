import { useCallback, type ReactNode } from "react";
import { ResearchProgress } from "./ResearchQuery";
import type { WorkbenchApi, Job } from "./workbench-api";
import { Notice, dateText, generationWait, pending, workbenchStageLabels } from "./workbench-ui";
import { qualityLabels, reviewLabel, synthesisLabel } from "./workbench-quality";
import WorkbenchReportFiles, { type ReportFileReader, type ReportFormat } from "./WorkbenchReportFiles";
import { archivedReportNotice, purgePendingNotice } from "./workbench-retention";

export default function WorkbenchReport({ api, job, available, readReport, enforceDeadline = true, formats, readAllowed = true, actions }: {
  api: WorkbenchApi; job: Job; available: boolean; readReport?: ReportFileReader;
  enforceDeadline?: boolean; formats?: ReportFormat[]; readAllowed?: boolean; actions?: ReactNode;
}) {
  const info = job.quality, coverage = job.coverage;
  const quality = { ...job, reviewOutcome: info?.reviewOutcome ?? job.reviewOutcome ?? job.reviewStatus,
    synthesisOutcome: info?.synthesisOutcome ?? job.synthesisOutcome ?? job.synthesisStatus };
  const labels = qualityLabels(quality);
  const readFile = useCallback<ReportFileReader>((format, signal) => readReport ? readReport(format, signal) : api.report(job.studyId, job.id, format, signal), [api, job.id, job.studyId, readReport]);
  const fileFormats = formats ?? (["html", "pdf", "json"] as const).filter(format => !!job.report?.[format]);
  const hasFiles = job.deleteState !== "pending" && job.deleteState !== "complete" && !(enforceDeadline && job.reportExpired) && fileFormats.length > 0;
  return <div className="wb-reader">
    {!hasFiles && actions && <div className="wb-actions wb-report-toolbar" role="group" aria-label="报告操作">{actions}</div>}
    {job.deleteState === "pending" ? <Notice>{purgePendingNotice}</Notice> : job.deleteState === "complete" ? <Notice>报告已删除。</Notice>
      : enforceDeadline && job.reportExpired ? <Notice>{archivedReportNotice}</Notice>
      : fileFormats.length ? <WorkbenchReportFiles id={job.reportId ?? job.id} formats={fileFormats} readFile={readFile} readableUntil={job.userReadableUntil ?? job.reportExpiresAt} enforceDeadline={enforceDeadline} readAllowed={readAllowed} available={available} actions={actions} />
      : <Notice>{pending(job) ? generationWait : job.status === "failed" ? "本次生成失败，请返回本研究查看重试操作。" : "尚无可用报告文件，请刷新记录或联系管理员。"}</Notice>}
    <section className="wb-report-details" aria-label="报告信息"><h3>{job.query}</h3><dl className="wb-metadata"><div><dt>资料检索范围</dt><dd>本次选择：最近 {job.days} 天
      {coverage && (coverage.startDate || coverage.endDate) ? <span className="wb-report-range">报告记录：{coverage.startDate ? <time dateTime={coverage.startDate}>{coverage.startDate}</time> : "开始日期未提供"} 至 {coverage.endDate ? <time dateTime={coverage.endDate}>{coverage.endDate}</time> : "结束日期未提供"}（北京时间）</span>
        : <span className="wb-report-range">目录未提供实际起止日期。</span>}</dd></div>
    {job.createdAt && <div><dt>提交时刻</dt><dd>{dateText(job.createdAt)}</dd></div>}<div><dt>{job.status === "complete" ? "生成时刻" : "结束时刻"}</dt><dd>{dateText(job.completedAt)}</dd></div>
    <div><dt>审查状态</dt><dd>{reviewLabel(quality.reviewOutcome)}</dd></div><div><dt>证据与综合</dt><dd>{synthesisLabel(quality.synthesisOutcome)}</dd></div>
    <div><dt>本人在线截止</dt><dd>{dateText(job.userReadableUntil ?? job.reportExpiresAt)}</dd></div></dl>
    {job.status === "complete" && (labels.length > 0 || !!info?.issues.length || info?.issuesTruncated) && <section className="wb-report-quality" aria-label="报告质量说明"><h4>报告中的质量说明</h4>
      {labels.length > 0 && <p>{labels.join(" · ")}</p>}
      {info?.issues.length ? <ul>{info.issues.map((issue, index) => <li key={index}>{issue.claim && <p>相关表述：{issue.claim}</p>}<p>{issue.reason}</p>{issue.sourceIds.length > 0 && <p className="wb-meta">来源编号：{issue.sourceIds.join("、")}</p>}</li>)}</ul>
        : <p className="wb-meta">目录未提供具体问题或依据。</p>}
      {info?.issuesTruncated && <p className="wb-meta">部分质量说明已省略。</p>}
    </section>}
    {job.status !== "complete" ? <ResearchProgress job={job} /> : !!job.stageHistory?.length && <details className="wb-report-stages"><summary>执行阶段记录</summary><ol>{job.stageHistory.map((stage, index) => <li key={index}>{workbenchStageLabels[stage] ?? "阶段未提供"}</li>)}</ol></details>}
    </section>
  </div>;
}
