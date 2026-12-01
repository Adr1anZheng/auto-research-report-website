import { CircleAlert, FileArchive, FileCheck2, FileClock, FileText, LoaderCircle, MessageSquare, MessageSquareText } from "lucide-react";
import type { Job, Study } from "./workbench-api";
import type { Operation } from "./WorkbenchWorkspace";
import { deadlineReached } from "./workbench-retention";
export default function WorkbenchConversationStatus({ study, latestJob, operation, statusError }: { study?: Study; latestJob?: Job; operation?: Operation; statusError?: boolean }) {
  const accepted = !!latestJob || !!study?.activeJobCount || !!study?.reportCount;
  const interaction = operation?.state === "pending" ? "正在提交报告请求" : operation?.state === "unknown" ? "提交结果待确认" : accepted ? "报告请求已提交" : "尚未提交";
  const Interaction = operation?.state === "pending" ? LoaderCircle : operation?.state === "unknown" ? CircleAlert : accepted ? MessageSquareText : MessageSquare;
  const active = !!study?.activeJobCount || latestJob?.status === "queued" || latestJob?.status === "running";
  const complete = latestJob?.status === "complete" || (!latestJob && !!study?.reportCount);
  const archived = latestJob?.status === "complete" && (!!latestJob.reportExpired || deadlineReached(latestJob.userReadableUntil ?? latestJob.reportExpiresAt));
  const report = statusError ? "状态暂未更新" : active ? latestJob?.status === "queued" ? "排队中" : "生成中" : latestJob?.status === "failed" ? "生成失败" : archived ? "已到期并存档" : complete ? "文件已生成，质量见报告" : "尚未生成";
  const Report = statusError || latestJob?.status === "failed" ? CircleAlert : active ? FileClock : archived ? FileArchive : complete ? FileCheck2 : FileText;
  return <span className="wb-conversation-status"><span className={"wb-interaction-status " + (accepted ? "wb-signal-complete" : "")} role="img" aria-label={"交互：" + interaction} title={"交互：" + interaction}><Interaction size={16} aria-hidden="true" /></span><span className={active ? "wb-signal-active" : complete && !archived ? "wb-signal-complete" : ""} role="img" aria-label={"报告：" + report} title={"报告：" + report}><Report size={16} aria-hidden="true" /></span></span>;
}
