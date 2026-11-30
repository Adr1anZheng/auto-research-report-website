import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { WorkbenchError, errorMessage, privateLocation, type WorkbenchApi, type Job, type Study, type Usage } from "./workbench-api";
import { ConfirmDialog, Notice, dateText, generationWait, pending } from "./workbench-ui";
import type { Draft, Operation } from "./WorkbenchWorkspace";
import WorkbenchReport from "./WorkbenchReport";
import WorkbenchJobCard from "./WorkbenchJobCard";
import { deletionAcceptedNotice, purgePendingNotice, reportDeletionScope, reportRetentionNotice } from "./workbench-retention";
export default function WorkbenchStudy({ api, id, jobId, revision, available, draft, onDraft, operation, operationError, onGenerate, onChanged, onJob, onLoaded, deletedReports, onReportDeleted }: {
  api: WorkbenchApi; id: string; jobId?: string; revision: number; available: boolean; draft: Draft; onDraft: (draft: Draft) => void;
  operation?: Operation; operationError?: string; onGenerate: (draft?: Draft, retryOf?: string) => void;
  onChanged: () => void; onJob: (id?: string) => void; onLoaded: (study?: Study) => void; deletedReports: ReadonlySet<string>; onReportDeleted: (id: string) => void;
}) {
  const [study, setStudy] = useState<Study>(), [jobs, setJobs] = useState<Job[]>([]), [total, setTotal] = useState(0), [usage, setUsage] = useState<Usage>();
  const [error, setError] = useState(""), [usageError, setUsageError] = useState(""), [loading, setLoading] = useState(true), [refresh, setRefresh] = useState(0);
  const [reportJob, setReportJob] = useState<Job>(), [jobError, setJobError] = useState("");
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [remove, setRemove] = useState<Job>();
  const [deletionMessage, setDeletionMessage] = useState("");
  const [deleteAttempts, setDeleteAttempts] = useState<Record<string, { job: Job; state: "pending" | "unknown" }>>({});
  const [busy, setBusy] = useState(false), [actionError, setActionError] = useState(""), [copyMessage, setCopyMessage] = useState("");
  const jobIdRef = useRef(jobId); jobIdRef.current = jobId;
  const loadedJobCountRef = useRef(0), jobsController = useRef<AbortController | undefined>(undefined);
  const [studyBusy, setStudyBusy] = useState(true), [jobBusy, setJobBusy] = useState(false);
  const historyPosition = useRef<number | undefined>(undefined);
  const mounted = useRef(true); useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    jobsController.current?.abort();
    const controller = new AbortController(); jobsController.current = controller;
    setError(""); setStudyBusy(true);
    const target = Math.max(20, loadedJobCountRef.current);
    async function loadJobs() {
      const collected = new Map<string, Job>(); let offset = 0, total = 0;
      do {
        const page = await api.jobs(id, offset, controller.signal);
        if (controller.signal.aborted) return;
        total = page.total; page.items.forEach(job => collected.set(job.id, job));
        const nextOffset = page.offset + page.items.length;
        if (!page.items.length || nextOffset <= offset) break;
        offset = nextOffset;
      } while (collected.size < target && offset < total);
      return { items: [...collected.values()], total };
    }
    // A failed read must not release the polling guard while its sibling is still in flight.
    Promise.allSettled([api.study(id, controller.signal), loadJobs()]).then(([next, page]) => {
      if (controller.signal.aborted) return;
      if (next.status === "rejected") throw next.reason;
      if (page.status === "rejected") throw page.reason;
      if (!page.value) return;
      loadedJobCountRef.current = page.value.items.length;
      setStudy(next.value); setJobs(page.value.items); setTotal(page.value.total);
    }).catch((error) => { if (!controller.signal.aborted) { setError(errorMessage(error));
      if (error instanceof WorkbenchError && [404, 410].includes(error.status)) { setStudy(undefined); setJobs([]); setReportJob(undefined); }
    } }).finally(() => { if (!controller.signal.aborted) { setLoading(false); setStudyBusy(false); } });
    api.usage(controller.signal).then((next) => { if (!controller.signal.aborted) { setUsage(next); setUsageError(""); } })
      .catch(() => { if (!controller.signal.aborted) { setUsage(undefined); setUsageError("暂时无法读取用量，提交时仍由服务端检查额度。"); } });
    return () => controller.abort();
  }, [api, id, revision, refresh]);
  useEffect(() => {
    if (studyBusy || jobBusy || busy || (!jobs.some(pending) && !study?.activeJobCount && !(reportJob && pending(reportJob)))) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => { if (!document.hidden) setRefresh(v => v + 1); }, 5000);
    };
    schedule(); document.addEventListener("visibilitychange", schedule);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", schedule); };
  }, [jobs, study?.activeJobCount, reportJob, refresh, studyBusy, jobBusy, busy]);
  useEffect(() => {
    setReportJob((old) => old?.id === jobId ? old : undefined); setJobError("");
    if (!jobId) { setJobBusy(false); return; }
    const controller = new AbortController(); setJobBusy(true);
    api.job(id, jobId, controller.signal).then((job) => { if (!controller.signal.aborted) setReportJob(job); })
      .catch((error) => { if (!controller.signal.aborted) setJobError(errorMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setJobBusy(false); });
    return () => controller.abort();
  }, [api, id, jobId, revision, refresh]);
  function openJob(next?: string) {
    if (next) historyPosition.current = window.scrollY;
    onJob(next);
  }
  useEffect(() => {
    if (jobId || historyPosition.current === undefined) return;
    const top = historyPosition.current;
    const timer = setTimeout(() => window.scrollTo(0, top), 0);
    return () => clearTimeout(timer);
  }, [jobId]);
  async function moreJobs() {
    if (busy || studyBusy) return;
    const controller = new AbortController(); jobsController.current = controller;
    setBusy(true); setActionError("");
    try {
      const page = await api.jobs(id, jobs.length, controller.signal);
      if (mounted.current && !controller.signal.aborted) {
        setJobs(old => {
          const next = [...old, ...page.items.filter(j => !old.some(v => v.id === j.id))];
          loadedJobCountRef.current = next.length; return next;
        });
        setTotal(page.total);
      }
    } catch (error) { if (mounted.current && !controller.signal.aborted) setActionError(errorMessage(error)); }
    finally { if (mounted.current) setBusy(false); }
  }
  useEffect(() => () => jobsController.current?.abort(), []);
  async function deleteContent(target: Job | undefined = remove) {
    if (!target || busy || !available) return; setBusy(true); setActionError("");
    try {
      const receipt = target.reportId ? await api.deleteArchive(target.reportId) : (await api.deleteJob(id, target.id), undefined);
      if (mounted.current) {
        if (receipt) {
          onReportDeleted(receipt.reportId);
          setDeleteAttempts(old => { const next = { ...old }; if (receipt.deleteState === "pending") next[target.id] = { job: target, state: "pending" }; else delete next[target.id]; return next; });
        }
        setDeletionMessage(receipt?.deleteState === "complete" ? "删除及文件清理已完成。" : receipt ? "" : target.status === "complete" ? deletionAcceptedNotice : "生成记录删除已确认。");
        if (jobIdRef.current === target.id) onJob(); setRemove(undefined); onChanged();
      }
    } catch (error) {
      if (mounted.current) {
        setRemove(undefined);
        if (target.reportId && error instanceof WorkbenchError && error.uncertain) setDeleteAttempts(old => ({ ...old, [target.id]: { job: target, state: "unknown" } }));
        else setActionError(errorMessage(error));
      }
    } finally { if (mounted.current) setBusy(false); }
  }
  async function copy(job?: string) {
    const url = new URL(window.location.href); url.search = ""; url.hash = privateLocation(id, job);
    try { await navigator.clipboard.writeText(url.href); if (mounted.current) setCopyMessage(job ? "报告链接已复制，仅本人登录后可访问。" : "研究链接已复制，仅本人登录后可访问。"); }
    catch { if (mounted.current) setCopyMessage("复制不可用，请复制浏览器地址。链接只供本人登录后定位。"); }
  }
  useEffect(() => { onLoaded(study); }, [study, onLoaded]);
  if (loading) return <Notice>正在读取当前研究…</Notice>;
  if (!study) return <Notice error>{error || "内容不存在、已到期或当前账号无法访问。"}<button onClick={() => setRefresh((v) => v + 1)}>重新读取研究</button></Notice>;
  const keyword = draft.query.trim(), valid = [...keyword].length >= 2 && [...keyword].length <= 120 && /[\p{L}\p{N}]/u.test(keyword);
  const unavailableQuota = !!usage && (usage.charged >= usage.dailyGenerationLimit || usage.active >= usage.activeJobLimit);
  const blocked = !available || !!operation || unavailableQuota;
  const reportActions = <><button onClick={() => openJob()}>返回研究</button><button onClick={() => void copy(jobId)}>复制报告链接</button></>;
  return <>
    <h2 className="wb-sr-only">{study.name}</h2>
    {copyMessage && <p role="status" className="wb-meta">{copyMessage}</p>}
    {deletionMessage && <Notice>{deletionMessage}</Notice>}
    {Object.values(deleteAttempts).map(attempt => <Notice key={attempt.job.id} error={attempt.state === "unknown"}>报告 #{attempt.job.number}：{attempt.state === "pending" ? purgePendingNotice : "删除结果尚未确认；检查将沿用原报告和同一删除操作。"}<button disabled={!available || busy} onClick={() => void deleteContent(attempt.job)}>{attempt.state === "pending" ? "检查清理状态" : "检查删除结果"}</button></Notice>)}
    {error && <Notice error>状态暂未更新：{error}<button onClick={() => setRefresh((v) => v + 1)}>恢复读取</button></Notice>}{actionError && <Notice error>{actionError}</Notice>}
    {jobId ? <section className="wb-card">{(deletedReports.has(jobId) || jobError || !reportJob) && <div className="wb-actions wb-report-toolbar" role="group" aria-label="报告操作">{reportActions}</div>}
      {deletedReports.has(jobId) ? <Notice>报告删除已确认，内容不可再读。</Notice> : jobError ? <Notice error>{jobError}<button onClick={() => setRefresh((v) => v + 1)}>重新读取记录</button></Notice> : !reportJob ? <Notice>正在读取这份生成记录…</Notice> : <WorkbenchReport key={reportJob.id} api={api} job={reportJob} available={available} actions={reportActions} />}</section>
      : <><section className="wb-card wb-generator" aria-labelledby="wb-generate-title"><h3 id="wb-generate-title">生成报告</h3><form className="wb-form wb-generation-form" onSubmit={(e) => { e.preventDefault(); if (valid && !blocked) onGenerate(draft); }}>
        <label><span className="wb-sr-only">报告内容</span><textarea name="query" value={draft.query} placeholder="请输入你想生成的报告内容" rows={3} maxLength={120} required disabled={!!operation} aria-describedby="wb-query-guidance" aria-invalid={draft.query.length > 0 && !valid ? true : undefined} onChange={(e) => onDraft({ ...draft, query: e.target.value })} /></label>
        <p id="wb-query-guidance" className={`wb-query-guidance ${draft.query.length > 0 && !valid ? "wb-warning" : "wb-meta"}`}>{draft.query.length > 0 && !valid ? "请输入 2–120 字，且包含文字或数字。" : "2–120 字"}</p>
        <div className="wb-generate-controls" role="group" aria-label="生成设置与额度">
          <label className="wb-days"><span className="wb-sr-only">检索时间</span><select value={draft.days} disabled={!!operation} onChange={(e) => onDraft({ ...draft, days: Number(e.target.value) })}>{[7, 30, 90, 180, 365].map((days) => <option key={days} value={days}>最近 {days} 天</option>)}</select></label>
          <button className="wb-primary" disabled={!valid || blocked}>{operation?.state === "pending" ? "正在提交…" : "生成报告"}</button>
          <span className="wb-quota-summary">{usage ? `今日已用 ${usage.charged}/${usage.dailyGenerationLimit} · 进行中 ${usage.active}/${usage.activeJobLimit}` : usageError ? "用量暂不可用，提交时核验" : "正在读取用量…"}</span>
          <button type="button" className="wb-quota-toggle" aria-expanded={quotaOpen} aria-controls="wb-quota-details" onClick={() => setQuotaOpen((open) => !open)}>额度详情</button>
        </div>
        <div id="wb-quota-details" className="wb-quota-details" role="region" aria-label="生成额度详情" hidden={!quotaOpen}>
          <p>额度跨本人所有研究合计，创建研究不计入。</p>
          {usage?.resetsAt && <p>北京时间 <time dateTime={usage.resetsAt}>{dateText(usage.resetsAt)}</time> 恢复日额度。</p>}
          {usageError && <p className="wb-warning">{usageError}</p>}
        </div>
        <p className="wb-wait">{generationWait}</p><p className="wb-meta wb-retention-note">{reportRetentionNotice}</p>
        {unavailableQuota && usage && <Notice>{usage.active >= usage.activeJobLimit ? "你有生成尚未结束，请在我的研究列表查看对应研究和进度，结束后再提交。" : "今日生成额度不足，可继续阅读已有报告，等待恢复或联系管理员。"}</Notice>}
        {operationError && <Notice error>{operationError}</Notice>}{operation?.state === "unknown" && <Notice error>{operation.error}<button type="button" disabled={!available} onClick={() => onGenerate()}>检查本次提交结果</button><button type="button" onClick={() => setRefresh(v => v + 1)}>刷新任务列表</button><p>检查沿用原研究、原参数和同一次操作标记，不另建生成。</p></Notice>}
      </form></section>
      <section className="wb-card wb-history" aria-labelledby="wb-history-title"><div className="wb-section-heading"><h3 id="wb-history-title">报告与生成记录</h3><button className="wb-refresh" aria-label="刷新状态" title="刷新状态" onClick={() => setRefresh((v) => v + 1)}><RefreshCw size={17} aria-hidden="true" /></button></div>
        {!jobs.length && <p className="wb-empty">这项研究还没有报告。填写上方内容后可生成第一份。</p>}
        <ol className="wb-job-list">{jobs.filter(job => !deletedReports.has(job.reportId ?? job.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number).map((job) => <WorkbenchJobCard key={job.id} api={api} job={job} available={available} busy={busy} interrupted={!!error}
          retryDisabled={!available || !!operation || unavailableQuota} onOpen={() => openJob(job.id)} onRemove={() => setRemove(job)} onRetry={() => onGenerate(undefined, job.id)} />)}</ol>
        {jobs.length < total && <button disabled={busy || studyBusy} onClick={() => void moreJobs()}>加载更多生成记录</button>}
      </section></>}
    {remove && <ConfirmDialog title={remove.status === "complete" ? "删除这份报告" : "删除这条生成记录"} busy={busy} onCancel={() => setRemove(undefined)} onConfirm={() => void deleteContent()}>
      <p>#{remove.number} · {remove.query}</p><p>{remove.status === "complete" ? reportDeletionScope : "只删除选中的终态生成记录及其提问。本研究和其他报告保留。"}</p><p>已登记的生成用量和不含正文的操作记录继续保留。</p>
    </ConfirmDialog>}
  </>;
}
