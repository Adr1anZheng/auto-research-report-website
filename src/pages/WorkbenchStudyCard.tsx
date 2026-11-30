import { useEffect, useRef, useState, type FormEvent } from "react";
import { MoreHorizontal } from "lucide-react";
import { errorMessage, privateLocation, type Study, type WorkbenchApi } from "./workbench-api";
import { ConfirmDialog, dateText } from "./workbench-ui";
import { studyDeletionScope } from "./workbench-retention";

export default function WorkbenchStudyCard({ api, study, selected, pinned, available, onChoose, onChanged, onDeleted }: {
  api: WorkbenchApi; study: Study; selected: boolean; pinned?: boolean; available: boolean;
  onChoose: () => void; onChanged: () => void; onDeleted: (id: string) => void;
}) {
  const [open, setOpen] = useState(false), [rename, setRename] = useState(false), [remove, setRemove] = useState(false);
  const [name, setName] = useState(study.name), [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const menu = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), nameInput = useRef<HTMLInputElement>(null), mounted = useRef(true);
  const onDeletedRef = useRef(onDeleted), onChangedRef = useRef(onChanged);
  onDeletedRef.current = onDeleted; onChangedRef.current = onChanged;
  const menuId = `wb-study-menu-${study.id}`;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  useEffect(() => { if (rename) nameInput.current?.focus(); }, [rename]);
  async function copy() {
    setOpen(false); setError(""); setMessage("");
    const url = new URL(window.location.href); url.search = ""; url.hash = privateLocation(study.id);
    try { await navigator.clipboard.writeText(url.href); if (mounted.current) setMessage("研究链接已复制，仅本人登录后可访问。"); }
    catch { if (mounted.current) setError("复制不可用，请打开这项研究后复制浏览器地址。"); }
  }
  async function saveName(event: FormEvent) {
    event.preventDefault(); if (busy || !available || !name.trim()) return;
    setBusy(true); setError(""); setMessage("");
    try { await api.renameStudy(study.id, name.trim()); if (mounted.current) { setRename(false); onChangedRef.current(); trigger.current?.focus(); } }
    catch (error) { if (mounted.current) setError(errorMessage(error)); }
    finally { if (mounted.current) setBusy(false); }
  }
  async function deleteStudy() {
    if (busy || !available || study.activeJobCount > 0) return;
    setBusy(true); setError(""); setMessage("");
    try { await api.deleteStudy(study.id); if (mounted.current) onDeletedRef.current(study.id); }
    catch (error) { if (mounted.current) setError(errorMessage(error)); }
    finally { if (mounted.current) { setBusy(false); setRemove(false); } }
  }
  return <li className="wb-study-item" data-selected={selected || undefined}>
    <div role="group" aria-label={`研究 ${study.name}`}>
      <button className="wb-study-select" aria-current={selected ? "page" : undefined} onClick={() => { setOpen(false); onChoose(); }}>
        <strong>{study.name}</strong>{pinned && <span className="wb-study-current-tag">当前研究</span>}
        <span>{study.reportCount ? `${study.reportCount} 份报告` : "暂无可读报告"}{study.activeJobCount > 0 && ` · ${study.activeJobCount} 项生成中`}</span>
        <small>最近活动 {dateText(study.updatedAt)}</small>
      </button>
      <div className="wb-study-more" ref={menu}>
        <button className="wb-study-menu-trigger" ref={trigger} aria-label="更多研究操作" title="更多操作" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(value => !value)}><MoreHorizontal size={18} aria-hidden="true" /></button>
        {open && <div className="wb-study-menu" id={menuId} role="group" aria-label="研究操作">
          <button onClick={() => void copy()}>复制链接</button>
          <button disabled={!available || busy} onClick={() => { setOpen(false); setName(study.name); setRename(true); setError(""); setMessage(""); }}>重命名</button>
          <details className="wb-study-info"><summary>研究信息</summary>
            <p>研究保留至 {dateText(study.expiresAt)}</p><p>报告文件逐份到期</p>{study.description && <p className="wb-study-description">{study.description}</p>}
          </details>
          <button className="wb-danger-text wb-study-delete" disabled={!available || busy || study.activeJobCount > 0} title={study.activeJobCount > 0 ? "有生成尚未结束，暂不能删除整项研究" : undefined} onClick={() => { setOpen(false); setRemove(true); setError(""); setMessage(""); }}>删除研究</button>
          {study.activeJobCount > 0 && <p className="wb-meta">有生成尚未结束，暂不能删除整项研究。</p>}
        </div>}
      </div>
      {rename && <form className="wb-study-rename" onSubmit={saveName}><label>新的研究名称<input ref={nameInput} value={name} maxLength={120} required disabled={busy} onChange={event => setName(event.target.value)} /></label>
        <div className="wb-actions"><button disabled={busy || !available || !name.trim()}>保存名称</button><button type="button" disabled={busy} onClick={() => { setRename(false); setError(""); trigger.current?.focus(); }}>取消</button></div>
      </form>}
      {message && <p className="wb-study-feedback wb-meta" role="status">{message}</p>}{error && <p className="wb-study-feedback wb-error-text" role="alert">{error}</p>}
      {remove && <ConfirmDialog title="删除整项研究" busy={busy} onCancel={() => { setRemove(false); trigger.current?.focus(); }} onConfirm={() => void deleteStudy()}>
        <p>{study.name}</p><p>{studyDeletionScope}</p><p>已登记的生成用量和不含正文的操作记录继续保留。</p>
      </ConfirmDialog>}
    </div>
  </li>;
}
