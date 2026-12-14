import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { AppShell } from "./components/AppShell";
import { LogoMark } from "./components/Logo";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import InvitePage from "./pages/InvitePage";
import PublicChatPage from "./pages/PublicChatPage";
import OverviewPage from "./pages/OverviewPage";
import InboxPage from "./pages/InboxPage";
import PainRadarPage from "./pages/PainRadarPage";
import CustomersPage from "./pages/CustomersPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import TeamPage from "./pages/TeamPage";
import IntegrationsPage from "./pages/IntegrationsPage";
import SettingsPage from "./pages/SettingsPage";
import NotFoundPage from "./pages/NotFoundPage";

function FullPageLoader() {
  return (
    <div className="full-loader" role="status" aria-live="polite">
      <div className="full-loader-mark">
        <LogoMark size={44} />
      </div>
      <div className="full-loader-bar">
        <span />
      </div>
      <p>Opening your workspace…</p>
    </div>
  );
}

function ProtectedRoute() {
  const { user, loading, workspace } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (!workspace) {
    return (
      <div className="full-loader">
        <LogoMark size={44} />
        <p>Your account is not attached to a workspace yet.</p>
        <a className="btn btn-primary" href="/login">
          Back to sign in
        </a>
      </div>
    );
  }
  return <Outlet />;
}

function PublicOnlyRoute() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (user) return <Navigate to="/app/overview" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route path="/invite/:token" element={<InvitePage />} />
      <Route path="/chat/:key" element={<PublicChatPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/app" element={<AppShell />}>
          <Route index element={<Navigate to="/app/overview" replace />} />
          <Route path="overview" element={<OverviewPage />} />
          <Route path="inbox" element={<InboxPage />} />
          <Route path="inbox/:conversationId" element={<InboxPage />} />
          <Route path="pain-radar" element={<PainRadarPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="team" element={<TeamPage />} />
          <Route path="integrations" element={<IntegrationsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
