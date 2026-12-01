import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Github, ShieldCheck } from "lucide-react";
import { Notice } from "./workbench-ui";
import { useWorkbenchSession } from "./WorkbenchSession";
import { adminLocation, archivesLocation, safeResearchContext, siteLoginReturn } from "./workbench-navigation";
import { WorkbenchError, type Session, type WorkbenchApi } from "./workbench-api";
import WorkbenchWorkspace from "./WorkbenchWorkspace";
import WorkbenchAdmin from "./WorkbenchAdmin";
import WorkbenchArchives from "./WorkbenchArchives";
import "./workbench.css";

export default function ResearchWorkbench() {
  const state = useWorkbenchSession(), location = useLocation(), navigate = useNavigate();
  const admin = location.pathname === adminLocation, archives = location.pathname === archivesLocation;
  if (!state) return <div className="workbench"><Notice>正在确认登录状态…</Notice></div>;
  const { api, session, checking, validating, message, checkError, connection, logoutRetry, checkSession, logout, loginLocal, research, openResearch, rememberResearch } = state;
  const returnTo = siteLoginReturn(location.pathname, location.search);
  if (!session) return <section className="workbench wb-login" aria-labelledby="wb-title">
    <header><span className="wb-eyebrow"><ShieldCheck size={16} />个人研究工作台</span><h1 id="wb-title">{admin ? "管理后台" : archives ? "已归档报告" : "研究查询"}</h1>
      <p>{admin ? "请先登录，只有管理员可以访问管理后台。" : "在一项研究中持续生成报告，旧报告和生成记录分别保留。"}</p></header>
    {checking ? <Notice>正在确认登录状态…</Notice> : <>
      {message && <Notice>{message}</Notice>}
      {logoutRetry !== null ? <button className="wb-primary" onClick={() => void logout(logoutRetry)}>重试退出</button>
        : <a className="wb-button wb-primary" href={`/auth/github/login?${new URLSearchParams({ return_to: returnTo })}`}><Github size={18} />使用 GitHub 登录</a>}
      {logoutRetry === null && <LocalAdminLogin loginLocal={loginLocal} />}
      {checkError && <Notice error><p>{checkError}</p><button disabled={validating} onClick={() => void checkSession()}>{validating ? "正在检查…" : "重试"}</button></Notice>}
      <p className="wb-muted">研究查询须由管理员开通，访客无权限使用。</p>
      {admin && <Link className="wb-button" to="/research">返回我的研究</Link>}
    </>}
  </section>;
  return <div className="workbench">
    {connection && <Notice error>{connection} <button disabled={validating} onClick={() => void checkSession()}>{validating ? "正在检查…" : "重试"}</button></Notice>}
    <SignedWorkbench key={session.member.user_id} api={api} session={session} available={!connection} research={research} openResearch={openResearch} onArchives={() => navigate(archivesLocation, { state: { researchReturn: rememberResearch() } })} />
  </div>;
}
function LocalAdminLogin({ loginLocal }: { loginLocal: (username: string, password: string) => Promise<void> }) {
  const [open, setOpen] = useState(false), [username, setUsername] = useState("");
  const [password, setPassword] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const passwordInput = useRef<HTMLInputElement>(null), alive = useRef(true);
  useEffect(() => {
    const input = passwordInput.current;
    return () => { if (input) input.value = ""; };
  }, [open]);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; if (passwordInput.current) passwordInput.current.value = ""; setPassword(""); };
  }, []);
  function toggle() {
    if (open) { setPassword(""); if (passwordInput.current) passwordInput.current.value = ""; setError(""); }
    setOpen(!open);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !username.trim() || !password) return;
    setBusy(true); setError("");
    const pending = loginLocal(username.trim(), password);
    setPassword("");
    try { await pending; }
    catch (failure) {
      if (!alive.current) return;
      setError(failure instanceof WorkbenchError && failure.status === 401 ? "用户名或密码错误。"
        : failure instanceof WorkbenchError && failure.status === 429 ? (failure.retryAfter ? `登录尝试过于频繁，请 ${failure.retryAfter} 秒后重试。` : "登录尝试过于频繁，请稍后重试。")
        : "登录暂未完成，请检查网络或稍后重试。");
    } finally { if (alive.current) setBusy(false); }
  }
  return <div className="wb-local-login">
    <button className="wb-local-toggle" type="button" aria-expanded={open} aria-controls="wb-local-login-panel" onClick={toggle}>管理员本地账密登录</button>
    {open && <form id="wb-local-login-panel" className="wb-local-form" onSubmit={submit}>
      <label htmlFor="wb-local-username">管理员用户名</label>
      <input id="wb-local-username" type="text" name="username" autoComplete="username" maxLength={64} required value={username} onChange={event => setUsername(event.target.value)} />
      <label htmlFor="wb-local-password">密码</label>
      <input ref={passwordInput} id="wb-local-password" type="password" name="password" autoComplete="current-password" maxLength={256} required value={password} onChange={event => setPassword(event.target.value)} />
      <button type="submit" disabled={busy || !username.trim() || !password}>{busy ? "正在登录…" : "管理员登录"}</button>
      {error && <p className="wb-local-error" role="alert">{error}</p>}
    </form>}
  </div>;
}
function SignedWorkbench({ api, session, available, research, openResearch, onArchives }: {
  api: WorkbenchApi; session: Session; available: boolean; research: { path: string; scrollY: number }; openResearch: (path: string) => void; onArchives: () => void;
}) {
  const location = useLocation(), admin = location.pathname === adminLocation, archives = location.pathname === archivesLocation;
  const [visitedResearch, setVisitedResearch] = useState(!admin && !archives);
  const [deletedReports, setDeletedReports] = useState<ReadonlySet<string>>(new Set());
  const [visitedArchives, setVisitedArchives] = useState(archives);
  const [visitedAdmin, setVisitedAdmin] = useState(admin && session.member.is_admin);
  const context = safeResearchContext(location.state?.researchReturn) ?? research;
  useEffect(() => {
    if (!admin && !archives) setVisitedResearch(true);
    if (archives) setVisitedArchives(true);
    if (admin && session.member.is_admin) setVisitedAdmin(true);
  }, [admin, archives, session.member.is_admin]);
  useEffect(() => {
    if (admin || archives) return;
    const restore = safeResearchContext(location.state?.researchRestore);
    if (!restore) return;
    const timer = setTimeout(() => window.scrollTo(0, restore.scrollY), 0);
    return () => clearTimeout(timer);
  }, [admin, archives, location.key]);
  const search = admin || archives ? context.path.slice(context.path.indexOf("?") < 0 ? context.path.length : context.path.indexOf("?")) : location.search;
  return <>
    {(visitedResearch || (!admin && !archives)) && <div hidden={admin || archives} data-workbench-view="research">
      <WorkbenchWorkspace api={api} available={available} researchSearch={search} onNavigate={openResearch} onArchives={onArchives} deletedReports={deletedReports} onReportDeleted={id => setDeletedReports(old => new Set([...old, id]))} />
    </div>}
    {archives && <header className="wb-top wb-admin-heading"><div><span className="wb-eyebrow">个人研究工作台</span><h1>已归档报告</h1></div><Link className="wb-button" to={context.path} state={{ researchRestore: context }}>返回我的研究</Link></header>}
    {(visitedArchives || archives) && <div hidden={!archives} data-workbench-view="archives"><WorkbenchArchives api={api} available={available && archives} onDeleteConfirmed={id => setDeletedReports(old => new Set([...old, id]))} /></div>}
    {admin && <header className="wb-top wb-admin-heading"><div><span className="wb-eyebrow">个人研究工作台 / 管理</span><h1>管理后台</h1></div>
      <Link className="wb-button" to={context.path} state={{ researchRestore: context }}>返回我的研究</Link></header>}
    {session.member.is_admin ? (visitedAdmin || admin) && <div hidden={!admin} data-workbench-view="admin"><WorkbenchAdmin api={api} available={available} /></div>
      : admin && <Notice error>当前账号没有管理权限。请返回本人的研究，或使用具有管理权限的账号登录。</Notice>}
  </>;
}
