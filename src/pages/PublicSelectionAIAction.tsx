import { Sparkles } from "lucide-react";
import { useAgentSelection } from "./AgentSelectionContext";
import { readerKind, type PublicSelection } from "./public-content-source";

/** Shares the existing Agent draft bridge; never submits a turn on selection. */
export default function PublicSelectionAIAction({ selection, disabled = false, compact, onPrepared }: {
  selection: PublicSelection; disabled?: boolean; compact?: boolean; onPrepared?: () => void;
}) {
  const assistant = useAgentSelection();
  if (!assistant) return null;
  return <button type="button" disabled={disabled} onClick={() => {
    assistant.openSelection({
      id: `public:${crypto.randomUUID()}`, kind: "public_selection",
      label: readerKind(selection.source) === "daily" ? "日报选文" : "专题选文",
      dailyReportId: selection.target.dailyReportId, anchor: selection.target.anchor,
    }, selection.highlightText);
    onPrepared?.();
  }}>{compact ? <><Sparkles size={16} aria-hidden />问 AI</> : "放入AI助手"}</button>;
}
