import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Blocks,
  Check,
  ChevronsUpDown,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Radar,
  Settings,
  Sun,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { Logo } from "./Logo";
import { Avatar } from "./ui";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api } from "../lib/api";
import { roleLabel } from "../lib/format";

const NAV_ITEMS = [
  { to: "/app/overview", label: "Overview", icon: LayoutDashboard, end: false },
  { to: "/app/inbox", label: "Inbox", icon: Inbox, badgeKey: "unread" },
  { to: "/app/pain-radar", label: "Pain Radar", icon: Radar, accent: true },
  { to: "/app/customers", label: "Customers", icon: Users },
  { to: "/app/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/app/team", label: "Team", icon: UsersRound },
  { to: "/app/integrations", label: "Integrations", icon: Blocks },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

export function AppShell() {
  const { user, workspace, workspaces, role, switchWorkspace, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [wsOpen, setWsOpen] = useState(false);
  const wsRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const countsQuery = useQuery<{ counts: { unread: number; unresolved: number; all: number } }>({
    queryKey: ["inbox-counts"],
    queryFn: () => api("/conversations?limit=1"),
    staleTime: 20_000,
    refetchInterval: 45_000,
    enabled: Boolean(workspace),
  });

  useEffect(() => {
    setMobileOpen(false);
    setWsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (wsRef.current && !wsRef.current.contains(e.target as Node)) setWsOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const unread = countsQuery.data?.counts?.unread ?? 0;

  const handleSwitch = (id: string) => {
    if (id !== workspace?.id) {
      switchWorkspace(id);
      navigate("/app/overview");
    }
    setWsOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <div className="app-shell">
      {mobileOpen && <button type="button" className="sidebar-scrim" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-top">
          <NavLink to="/app/overview" className="sidebar-brand" aria-label="ReplyDesk home">
            <Logo light />
          </NavLink>
          <button type="button" className="sidebar-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>

        <div className="ws-switch" ref={wsRef}>
          <button type="button" className="ws-switch-btn" onClick={() => setWsOpen((v) => !v)} aria-expanded={wsOpen} aria-haspopup="listbox">
            <span className="ws-monogram">{workspace?.name?.slice(0, 1).toUpperCase() || "W"}</span>
            <span className="ws-switch-text">
              <strong>{workspace?.name || "Workspace"}</strong>
              <small>{workspace ? `${roleLabel(workspace.role)} · ${workspace.plan === "growth" ? "Growth" : workspace.plan}` : "No workspace"}</small>
            </span>
            <ChevronsUpDown size={15} aria-hidden />
          </button>
          {wsOpen && (
            <div className="ws-menu" role="listbox" aria-label="Switch workspace">
              <div className="ws-menu-label">Your workspaces</div>
              {workspaces.map((w) => (
                <button key={w.id} type="button" role="option" aria-selected={w.id === workspace?.id} className={`ws-menu-item ${w.id === workspace?.id ? "is-active" : ""}`} onClick={() => handleSwitch(w.id)}>
                  <span className="ws-monogram ws-monogram-sm">{w.name.slice(0, 1).toUpperCase()}</span>
                  <span className="ws-menu-text">
                    <strong>{w.name}</strong>
                    <small>{roleLabel(w.role)}</small>
                  </span>
                  {w.id === workspace?.id && <Check size={15} aria-hidden />}
                </button>
              ))}
              <div className="ws-menu-foot">Each workspace has isolated conversations, customers and credentials.</div>
            </div>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="sidebar-label">Workspace</div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge = item.badgeKey === "unread" && unread > 0 ? (unread > 99 ? "99+" : String(unread)) : null;
            return (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-item ${isActive ? "is-active" : ""} ${item.accent ? "nav-item-accent" : ""}`}>
                <Icon size={18} strokeWidth={1.9} aria-hidden />
                <span>{item.label}</span>
                {item.accent && <span className="nav-spark" aria-hidden />}
                {badge && <span className="nav-badge">{badge}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-tip">
          <span className="sidebar-tip-kicker">Pain Radar</span>
          <strong>Turn messages into moves.</strong>
          <p>Run an AI scan to group recurring complaints and surface what to fix next.</p>
          <NavLink to="/app/pain-radar" className="sidebar-tip-link">
            Open radar <span aria-hidden>→</span>
          </NavLink>
        </div>

        <div className="sidebar-user">
          <Avatar name={user?.name || "User"} color={user?.avatar_color} size={36} />
          <div className="sidebar-user-text">
            <strong>{user?.name}</strong>
            <small>{roleLabel(role || "")} · {user?.email}</small>
          </div>
          <button type="button" className="sidebar-icon-btn" onClick={toggleTheme} aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"} title={theme === "light" ? "Dark mode" : "Light mode"}>
            {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <button type="button" className="sidebar-icon-btn" onClick={handleLogout} aria-label="Sign out" title="Sign out">
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="mobile-topbar">
          <button type="button" className="icon-btn" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu size={20} />
          </button>
          <NavLink to="/app/overview" aria-label="ReplyDesk home">
            <Logo size={28} />
          </NavLink>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
          </button>
        </header>
        <main className="page-wrap">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
