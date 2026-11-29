import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, Github, LogOut } from "lucide-react";
import { useWorkbenchSession } from "../pages/WorkbenchSession";
import { adminLocation, archivesLocation, safeResearchContext, siteLoginReturn } from "../pages/workbench-navigation";
import { workbenchEntry } from "../pages/workbench-api";
import { dateText } from "../pages/workbench-ui";
import "./workbench-account.css";

export default function WorkbenchAccount() {
  const state = useWorkbenchSession();
  const location = useLocation(), navigate = useNavigate();
  const menu = useRef<HTMLDetailsElement>(null), trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) menu.current?.removeAttribute("open"); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  useEffect(() => { menu.current?.removeAttribute("open"); }, [location.key]);
  if (!state?.session) {
    const returnTo = siteLoginReturn(location.pathname, location.search);
    const fixedEntry = workbenchEntry(import.meta.env.VITE_WORKBENCH_ORIGIN);
    const loginPath = `/auth/github/login?${new URLSearchParams({ return_to: returnTo })}`;
    const href = import.meta.env.VITE_WORKBENCH_MODE === "enabled" ? loginPath : fixedEntry ? new URL(loginPath, fixedEntry).href : undefined;
    const logoutUnconfirmed = state?.logoutRetry != null;
    const label = logoutUnconfirmed ? "退出待确认" : "GitHub 登录";
    const content = <><Github size={17} aria-hidden="true" /><span>{label}</span></>;
    if (state?.checking || logoutUnconfirmed) return <span className="wb-header-signin wb-header-signin-pending" role="status" aria-label={state.checking ? "正在确认登录状态" : "退出尚未确认"}>{content}</span>;
    if (href) return <a className="wb-header-signin" href={href} aria-label="GitHub 登录">{content}</a>;
    return <details className="wb-header-account wb-header-signin-unavailable" ref={menu} onKeyDown={(event) => {
      if (event.key === "Escape") { menu.current?.removeAttribute("open"); trigger.current?.focus(); }
    }}>
      <summary className="wb-header-signin" aria-label="GitHub 登录" ref={(element) => { trigger.current = element; }}>{content}</summary>
      <div className="wb-account-menu" role="status">登录暂不可用，请联系管理员。</div>
    </details>;
  }
  const { session, logout, rememberResearch } = state;
  const context = safeResearchContext(location.state?.researchReturn) ?? state.research;
  function close() { menu.current?.removeAttribute("open"); }
  return <details className="wb-header-account" ref={menu} onKeyDown={(event) => {
    if (event.key === "Escape") { close(); trigger.current?.focus(); event.stopPropagation(); }
  }}>
    <summary ref={(element) => { trigger.current = element; }} aria-label={`账号菜单 @${session.member.github_login}`}>
      <Github size={17} aria-hidden="true" /><span className="wb-header-login">@{session.member.github_login}</span><ChevronDown size={13} aria-hidden="true" />
    </summary>
    <nav className="wb-account-menu" aria-label="账号操作">
      <p className="wb-account-identity">@{session.member.github_login}</p>
      <p className="wb-account-expiry">当前设备会话至 {dateText(session.expires_at)}</p>
      <Link to={context.path} state={{ researchRestore: context }} onClick={close}>我的研究</Link>
      <Link to={archivesLocation} onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault(); const researchReturn = rememberResearch(); close(); navigate(archivesLocation, { state: { researchReturn } });
      }}>已归档报告</Link>
      {session.member.is_admin && <Link to={adminLocation} onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        const researchReturn = rememberResearch(); close(); navigate(adminLocation, { state: { researchReturn } });
      }}>管理后台</Link>}
      <div className="wb-account-menu-divider" />
      <button type="button" onClick={() => { close(); void logout(false); }}><LogOut size={15} aria-hidden="true" />退出当前设备</button>
      <button type="button" onClick={() => { close(); void logout(true); }}>退出所有设备</button>
    </nav>
  </details>;
}

/** Research pages already show these messages beside their existing login area. */
export function WorkbenchSessionNotice() {
  const state = useWorkbenchSession(), location = useLocation();
  if (!state || state.checking || /^\/research(?:\/|$)/.test(location.pathname)) return null;
  const { session, message, checkError, connection, validating, checkSession, logoutRetry, logout } = state;
  const notice = session ? connection : message;
  if (!notice && !checkError && logoutRetry === null) return null;
  return <section className="wb-site-session-notice" aria-label="账号状态" role={checkError || logoutRetry !== null ? "alert" : "status"}>
    {notice && <p>{notice}</p>}
    {!session && checkError && <p>{checkError}</p>}
    {logoutRetry !== null ? <button type="button" onClick={() => void logout(logoutRetry)}>重试退出</button>
      : checkError && <button type="button" disabled={validating} onClick={() => void checkSession()}>{validating ? "正在检查…" : "重试"}</button>}
  </section>;
}
