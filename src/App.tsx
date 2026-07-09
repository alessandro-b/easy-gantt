import { useEffect, useRef, useState } from "react";
import { usePersistentState } from "./utils/persist";
import { useIsCompact } from "./utils/useIsCompact";
import { StoreProvider } from "./state/store";
import { OrgProvider, useOrg, useOrgOptional } from "./state/org";
import { AuthProvider, useAuth } from "./auth";
import { LoginView } from "./components/LoginView";
import { GanttView } from "./components/GanttView";
import { TasksView } from "./components/TasksView";
import { KanbanView } from "./components/KanbanView";
import { ReportsView } from "./components/ReportsView";
import { PeopleView } from "./components/PeopleView";
import { ClientsView } from "./components/ClientsView";
import { OrganizationView } from "./components/OrganizationView";
import { PersonalSettingsView } from "./components/PersonalSettingsView";
import { AuditLogView } from "./components/AuditLogView";
import { AiChat } from "./components/AiChat";
import {
  IconGantt, IconList, IconKanban, IconUsers, IconBuilding, IconBriefcase, IconSettings,
  IconMenu, IconPanelLeftClose, IconHistory, IconReport,
} from "./components/Icons";
import { OrgAvatar } from "./components/OrgAvatar";
import { useStore } from "./state/store";

type View = "gantt" | "tasks" | "kanban" | "people" | "clients" | "organization" | "audit" | "reports" | "personal";

const NAV: { id: View; label: string; Icon: React.ComponentType<{ size?: number }> }[] = [
  { id: "gantt",        label: "Gantt",        Icon: IconGantt },
  { id: "tasks",        label: "Tasks",        Icon: IconList },
  { id: "kanban",       label: "Kanban",       Icon: IconKanban },
  { id: "people",       label: "People",       Icon: IconUsers },
  { id: "clients",      label: "Clients",      Icon: IconBuilding },
  { id: "organization", label: "Organization", Icon: IconBriefcase },
  { id: "reports",      label: "Reports",      Icon: IconReport },
  { id: "audit",        label: "Audit log",    Icon: IconHistory },
];

function UserBadge({ collapsed }: { collapsed: boolean }) {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (!user) return null;
  const label = user.displayName || user.email || "Account";
  const initial = (label[0] || "?").toUpperCase();

  return (
    <div className={`user-badge ${collapsed ? "collapsed" : ""}`} ref={wrapRef}>
      <button className="user-badge-btn" onClick={() => setOpen((v) => !v)} title={label}>
        {user.photoURL
          ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
          : <span className="user-badge-initial">{initial}</span>}
        {!collapsed && <span className="user-badge-name">{label}</span>}
      </button>
      {open && (
        <div className="user-badge-menu">
          <div className="user-badge-email">{user.email}</div>
          <button className="ghost" onClick={() => { setOpen(false); signOut(); }}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function Shell({ readOnly = false }: { readOnly?: boolean }) {
  const [view, setView] = usePersistentState<View>("app:view", "gantt");
  const [navCollapsed, setNavCollapsed] = usePersistentState<boolean>("app:navCollapsed", false);
  const [logoFlash, setLogoFlash] = useState(0);
  // Migrate the now-removed "settings" view (merged into Organization).
  useEffect(() => {
    if ((view as string) === "settings") setView("organization");
  }, [view, setView]);
  // Compact layout at 900px or below (covers iPad portrait).
  const compact = useIsCompact(900);
  const effectiveCollapsed = navCollapsed || compact;
  const { hydrated } = useStore();
  if (!hydrated) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Easy Gantt</h1>
          <p className="login-sub">Loading your data…</p>
        </div>
      </div>
    );
  }
  return (
    <div className={`app ${effectiveCollapsed ? "nav-collapsed" : ""} ${readOnly ? "viewer-mode" : ""}`}>
      <aside className="sidebar">
        <div className="sidebar-head">
          <img
            src="/favicon.svg"
            alt=""
            className="sidebar-logo"
            key={logoFlash}
            data-flash={logoFlash > 0 ? "1" : undefined}
          />
          {!effectiveCollapsed && <h1>EASY GANTT</h1>}
        </div>
        {NAV.map((n) => (
          <div
            key={n.id}
            className={`nav-item ${view === n.id ? "active" : ""}`}
            onClick={() => setView(n.id)}
            title={n.label}
          >
            <span className="nav-icon"><n.Icon size={16} /></span>
            {!effectiveCollapsed && <span className="nav-label">{n.label}</span>}
          </div>
        ))}
        <div className="sidebar-spacer" />
        {readOnly && !effectiveCollapsed && (
          <div className="viewer-badge">👁 Read-only viewer</div>
        )}
        <OrgSwitcherPill collapsed={effectiveCollapsed} />
        <UserBadge collapsed={effectiveCollapsed} />
        <div
          className={`nav-item nav-personal ${view === "personal" ? "active" : ""}`}
          onClick={() => setView("personal")}
          title="Personal settings"
        >
          <span className="nav-icon"><IconSettings size={16} /></span>
          {!effectiveCollapsed && <span className="nav-label">Personal settings</span>}
        </div>
        <div className="footer">v0.2{!effectiveCollapsed && " · cloud sync"}</div>
        {!compact && (
          <button
            className="sidebar-toggle sidebar-toggle-edge"
            onClick={() => {
              setNavCollapsed((v) => !v);
              setLogoFlash((n) => n + 1);
            }}
            title={navCollapsed ? "Expand menu" : "Collapse menu"}
          >{navCollapsed ? <IconMenu size={14} /> : <IconPanelLeftClose size={14} />}</button>
        )}
      </aside>
      <main className="main" {...(readOnly ? { inert: "" as unknown as boolean } : {})}>
        <div className={`content ${view === "gantt" ? "no-pad" : ""}`}>
          {view === "gantt" && <GanttView />}
          {view === "tasks" && <TasksView />}
          {view === "kanban" && <KanbanView />}
          {view === "people" && <PeopleView />}
          {view === "clients" && <ClientsView />}
          {view === "organization" && <OrganizationView />}
          {view === "audit" && <AuditLogView />}
          {view === "reports" && <ReportsView />}
          {view === "personal" && <PersonalSettingsView />}
        </div>
      </main>
    </div>
  );
}

function OrgSwitcherPill({ collapsed }: { collapsed: boolean }) {
  const ctx = useOrgOptional();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (!ctx || !ctx.activeOrg) return null;
  const { orgs, activeOrg, switchOrg } = ctx;
  return (
    <div className={`org-switcher ${collapsed ? "collapsed" : ""}`} ref={wrapRef}>
      <button
        className="org-switcher-btn"
        onClick={() => setOpen((v) => !v)}
        title={`Organization: ${activeOrg.name}`}
      >
        <OrgAvatar name={activeOrg.name} logoUrl={activeOrg.logoUrl} size={18} />
        {!collapsed && <span className="org-switcher-name">{activeOrg.name}</span>}
        {!collapsed && <span className="org-switcher-caret">▾</span>}
      </button>
      {open && (
        <div className="org-switcher-menu">
          <div className="org-switcher-head">Organizations</div>
          {orgs.map((o) => (
            <button
              key={o.id}
              className={`org-switcher-item ${o.id === activeOrg.id ? "active" : ""}`}
              onClick={async () => {
                setOpen(false);
                if (o.id !== activeOrg.id) await switchOrg(o.id);
              }}
            >
              <span>{o.name}</span>
              {o.id === activeOrg.id && <span className="org-switcher-check">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Gate() {
  const { user, loading, configured } = useAuth();
  if (!configured) return <LoginView />;
  if (loading) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Easy Gantt</h1>
          <p className="login-sub">Loading…</p>
        </div>
      </div>
    );
  }
  if (!user) return <LoginView />;
  return (
    <OrgProvider>
      <OrgGate />
    </OrgProvider>
  );
}

function OrgGate() {
  const { ready, profile, activeOrg, myRole } = useOrg();
  if (!ready || !profile) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Easy Gantt</h1>
          <p className="login-sub">Setting up your workspace…</p>
        </div>
      </div>
    );
  }
  if (!activeOrg) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Easy Gantt</h1>
          <p className="login-sub">No active organization. Refresh or contact support.</p>
        </div>
      </div>
    );
  }
  const isViewer = myRole === "viewer";
  return (
    <StoreProvider orgId={activeOrg.id} readOnly={isViewer}>
      <Shell readOnly={isViewer} />
      {!isViewer && <AiChat />}
    </StoreProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
