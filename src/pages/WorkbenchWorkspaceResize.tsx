import { useRef, useState, type CSSProperties } from "react";
export function useWorkspaceWidth() {
  const [width, setWidth] = useState(() => { try { const value = Number(localStorage.getItem("sage-research-workspace-width")); return value >= 184 && value <= 360 ? value : 239; } catch { return 239; } });
  function change(value: number) { const next = Math.round(Math.max(184, Math.min(360, value))); setWidth(next); try { localStorage.setItem("sage-research-workspace-width", String(next)); } catch { /* optional preference */ } }
  return { width, change, style: { "--wb-sidebar-width": width + "px" } as CSSProperties };
}
export default function WorkbenchWorkspaceResize({ width, onChange }: { width: number; onChange: (value: number) => void }) {
  const drag = useRef<{ pointer: number; x: number; width: number } | undefined>(undefined);
  return <div className="wb-workspace-resizer" role="separator" aria-label="调整工作区宽度" aria-orientation="vertical" aria-valuemin={184} aria-valuemax={360} aria-valuenow={width} tabIndex={0}
    onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); drag.current = { pointer: event.pointerId, x: event.clientX, width }; event.currentTarget.setPointerCapture(event.pointerId); }}
    onPointerMove={event => { const current = drag.current; if (current?.pointer === event.pointerId) onChange(current.width + event.clientX - current.x); }}
    onPointerUp={event => { drag.current = undefined; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { drag.current = undefined; }} onLostPointerCapture={() => { drag.current = undefined; }}
    onKeyDown={event => { if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return; event.preventDefault(); onChange(event.key === "Home" ? 184 : event.key === "End" ? 360 : width + (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 24 : 8)); }} />;
}
