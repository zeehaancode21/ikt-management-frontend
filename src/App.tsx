import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";  
import { AppLayout } from "@/components/AppLayout";
import { Toaster } from "@/components/ui/toaster";
import { ConfirmHost } from "@/components/ConfirmHost";
import { UnsavedChangesGuard } from "@/components/UnsavedChangesGuard";
import { FullSpinner } from "@/components/Spinner";
import { useEffect, lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { SectionTabs, type SectionTab } from "@/components/SectionTabs";
import { CalendarRange } from "lucide-react";
import {
  AnimatedReportIcon,
  AnimatedLeavePortalIcon,
  AnimatedLeaveIcon,
  AnimatedWeekendIcon,
} from "@/components/icons/AnimatedEmployeeHubIcons";
import {
  AnimatedAdminConsoleTabIcon,
  AnimatedMediaHubTabIcon,
  AnimatedEmployeeHubTabIcon,
  AnimatedDashboardTabIcon,
} from "@/components/icons/AnimatedSectionTabIcons";

import Login from "./pages/Login";

// Loads a page on demand. If the file can't be fetched (typically right after a new version was
// deployed and the old file name no longer exists), the app reloads ONCE to pick up the new
// version instead of showing a blank screen. The guard stops any reload loop.
const CHUNK_RELOAD_KEY = "chunk-reload-once";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const mod = await factory();
      try { sessionStorage.removeItem(CHUNK_RELOAD_KEY); } catch { /* ignore */ }
      return mod;
    } catch (err) {
      let alreadyTried = true;
      try {
        alreadyTried = sessionStorage.getItem(CHUNK_RELOAD_KEY) === "1";
        if (!alreadyTried) sessionStorage.setItem(CHUNK_RELOAD_KEY, "1");
      } catch { /* storage blocked: do not reload */ }
      if (!alreadyTried) {
        window.location.reload();
        return new Promise<never>(() => { /* page is reloading */ });
      }
      throw err;
    }
  });
}

const Dashboard = lazyRetry(() => import("./pages/Dashboard"));
const LeavePortal = lazyRetry(() => import("./pages/LeavePortal"));
const PermissionPortal = lazyRetry(() => import("./pages/PermissionPortal"));
const AnnualRecord = lazyRetry(() => import("./pages/AnnualRecord"));
const WorkProgress = lazyRetry(() => import("./pages/WorkProgress"));
const WorkReport = lazyRetry(() => import("./pages/WorkReport"));
const WorkHoursDashboard = lazyRetry(() => import("./pages/WorkHoursDashboard"));
const AdminConsole = lazyRetry(() => import("./pages/AdminConsole"));
const SocialHub = lazyRetry(() => import("./pages/SocialHub"));
const NotFound = lazyRetry(() => import("./pages/NotFound"));
const Messages = lazyRetry(() => import("./pages/Messages"));
const DocumentManager = lazyRetry(() => import("./pages/DocumentManager"));
const OwnerMail = lazyRetry(() => import("./pages/OwnerMail"));
import { WebSocketProvider } from "@/context/WebSocketContext";
import { NotificationsProvider } from "@/context/NotificationsContext";
const MyDocuments = lazyRetry(() => import("./pages/MyDocuments"));
const Vault = lazyRetry(() => import("./pages/Vault"));
const MyProfile = lazyRetry(() => import("./pages/MyProfile"));
const WeekendAttendance = lazyRetry(() => import("./pages/WeekendAttendance"));
const WeekendAttendanceDashboard = lazyRetry(() => import("./pages/WeekendAttendanceDashboard"));
const EmployeeHub = lazyRetry(() => import("./pages/EmployeeHub"));
const RFI = lazyRetry(() => import("./pages/RFI"));
import RequireRfiAccess from "@/components/RequireRfiAccess";
import RequireProjectsAccess from "@/components/RequireProjectsAccess";
import { logger } from "@/lib/logger";
const SharedView = lazyRetry(() => import("./pages/Sharedview"));
const RfiSharedView = lazyRetry(() => import("./pages/RfiSharedView"));
const ClientLink = lazyRetry(() => import("./pages/ClientLink"));

// One sidebar entry, several pages: each list below becomes a tab bar shown
// above its pages. The page URLs (/leave, /permission, /reports,
// /weekend-attendance) are unchanged.
//
// Accent colors match EmployeeHub.tsx's owner tab strip exactly (same
// leave/permission/report/weekend colors), so the switching animation
// looks and feels identical wherever these pages are reached from.
const LEAVE_PERMISSION_TABS: SectionTab[] = [
  { to: "/leave", label: "Leave Portal", icon: AnimatedLeavePortalIcon, animatedIcon: true, badgeModule: "leave", accent: "#10b981", accentDark: "#047857", glowSoft: "rgba(16,185,129,0.35)", glowStrong: "rgba(16,185,129,0.6)" },
  { to: "/permission", label: "Permission Portal", icon: AnimatedLeaveIcon, animatedIcon: true, badgeModule: "permission", accent: "#f59e0b", accentDark: "#d97706", glowSoft: "rgba(245,158,11,0.35)", glowStrong: "rgba(245,158,11,0.6)" },
];

// The owner also gets the yearly per-employee record.
const OWNER_LEAVE_PERMISSION_TABS: SectionTab[] = [
  ...LEAVE_PERMISSION_TABS,
  { to: "/leave-annual", label: "Annual Record", icon: CalendarRange, accent: "#6366f1", accentDark: "#4338ca", glowSoft: "rgba(99,102,241,0.35)", glowStrong: "rgba(99,102,241,0.6)" },
];

const WORK_ATTENDANCE_TABS: SectionTab[] = [
  { to: "/reports", label: "Work Report", icon: AnimatedReportIcon, animatedIcon: true, accent: "#3b82f6", accentDark: "#1d4ed8", glowSoft: "rgba(59,130,246,0.35)", glowStrong: "rgba(59,130,246,0.6)" },
  { to: "/weekend-attendance", label: "Weekend Entry", icon: AnimatedWeekendIcon, animatedIcon: true, narrow: true, accent: "#8b5cf6", accentDark: "#7c3aed", glowSoft: "rgba(139,92,246,0.35)", glowStrong: "rgba(139,92,246,0.6)" },
];

// Owner sidebar: "Team Hub" combines what used to be two separate entries
// (Employee Hub + Dashboard) into one, with a tab bar to switch between them.
const TEAM_HUB_TABS: SectionTab[] = [
  { to: "/employee-hub", label: "Employee Hub", icon: AnimatedEmployeeHubTabIcon, animatedIcon: true, accent: "#6366f1", accentDark: "#4338ca", glowSoft: "rgba(99,102,241,0.35)", glowStrong: "rgba(99,102,241,0.6)" },
  { to: "/hours-dashboard", label: "Dashboard", icon: AnimatedDashboardTabIcon, animatedIcon: true, accent: "#0ea5e9", accentDark: "#0369a1", glowSoft: "rgba(14,165,233,0.35)", glowStrong: "rgba(14,165,233,0.6)" },
];

// Owner sidebar: "Admin & Media" combines what used to be two separate entries
// (Admin Console + Media Hub) into one, with a tab bar to switch between them.
const ADMIN_MEDIA_TABS: SectionTab[] = [
  { to: "/admin", label: "Admin Console", icon: AnimatedAdminConsoleTabIcon, animatedIcon: true, accent: "#14b8a6", accentDark: "#0f766e", glowSoft: "rgba(20,184,166,0.35)", glowStrong: "rgba(20,184,166,0.6)" },
  { to: "/social-hub", label: "Media Hub", icon: AnimatedMediaHubTabIcon, animatedIcon: true, accent: "#f43f5e", accentDark: "#be123c", glowSoft: "rgba(244,63,94,0.35)", glowStrong: "rgba(244,63,94,0.6)", disabled: true, disabledHint: "Coming soon" },
];

// Pages load on demand (the first time someone opens them) instead of all at once.
// While a page is loading, only the page area shows a spinner; the sidebar and tab bars stay in place.
function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<FullSpinner />}>{children}</Suspense>;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

// Shows the Admin Console / Media Hub tab bar for the owner only. Zeeshan's
// one-off Media Hub access (OwnerOrZeeshan) keeps the plain page, with no tabs
// that would point him at the owner-only Admin Console.
function AdminMediaLayout() {
  const { role } = useAuth();
  if (role !== "OWNER") return <Outlet />;
  return <SectionTabs tabs={ADMIN_MEDIA_TABS} ariaLabel="Admin and media" />;
}

function LeavePermissionLayout() {
  const { role } = useAuth();
  return <SectionTabs tabs={role === "OWNER" ? OWNER_LEAVE_PERMISSION_TABS : LEAVE_PERMISSION_TABS} ariaLabel="Leave and permission" />;
}

function OwnerOnly({ children }: { children: ReactNode }) {
  const { role } = useAuth();
  if (role !== "OWNER") return <Navigate to="/leave" replace />;
  return <>{children}</>;
}

function OwnerOrLead({ children }: { children: ReactNode }) {
  const { role } = useAuth();
  if (role !== "OWNER" && role !== "LEAD") return <Navigate to="/leave" replace />;
  return <>{children}</>;
}

// Guards the Weekend Attendance Dashboard: owners/admins monitor and manage
// everyone's weekend attendance, mirroring OwnerOnly/OwnerOrLead above.
function OwnerOrAdmin({ children }: { children: ReactNode }) {
  const { role } = useAuth();
  if (role !== "OWNER" && role !== "ADMIN") return <Navigate to="/weekend-attendance" replace />;
  return <>{children}</>;
}

// Social Hub is OWNER-only, plus a one-off allowance for Zeeshan specifically
// (not the whole LEAD role). Matching on `name` here is a stopgap since the
// frontend has no per-user permission concept yet — for anything more than
// this single exception, add real backend-driven per-user permissions
// instead of growing this name check.
function OwnerOrZeeshan({ children }: { children: ReactNode }) {
  const { role, name } = useAuth();
  const isZeeshan = (name || "").trim().toLowerCase() === "zeeshan";
  if (role !== "OWNER" && !isZeeshan) return <Navigate to="/leave" replace />;
  return <>{children}</>;
}

function App() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // Register after the page has finished loading. If that already happened by the time this
    // runs, register right away (the old code waited for an event that had already fired).
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .catch((err) => logger.error("❌ SW registration failed:", err));
    };
    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return (
    <AuthProvider>
      <ThemeProvider>          
        <WebSocketProvider>
          <NotificationsProvider>
          <BrowserRouter>
            <UnsavedChangesGuard />
            <div className="app-wrapper">
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/" element={<Navigate to="/login" replace />} />
                {/* Public read-only link for clients — no login (must stay OUTSIDE RequireAuth) */}
                <Route path="/share/:token" element={<Lazy><SharedView /></Lazy>} />
                {/* Public read-only LIVE RFI status for clients — also no login, also OUTSIDE RequireAuth */}
                <Route path="/share/rfi/:token" element={<Lazy><RfiSharedView /></Lazy>} />
                {/* Short client link: /client?link=TOKEN (or ?rfi=TOKEN). Same pages as /share, also no login, OUTSIDE RequireAuth */}
                <Route path="/client" element={<Lazy><ClientLink /></Lazy>} />

                <Route
                  element={
                    <RequireAuth>
                      <AppLayout />
                    </RequireAuth>
                  }
                >
                  <Route path="/my-profile" element={<Lazy><MyProfile /></Lazy>} />
                  <Route element={<AdminMediaLayout />}>
                    <Route path="/admin" element={<OwnerOnly><Lazy><AdminConsole /></Lazy></OwnerOnly>} />
                    <Route path="/social-hub" element={<OwnerOrZeeshan><Lazy><SocialHub /></Lazy></OwnerOrZeeshan>} />
                  </Route>
                  <Route path="/rfi" element={<RequireRfiAccess><Lazy><RFI /></Lazy></RequireRfiAccess>} />
                  <Route path="/dashboard" element={<RequireProjectsAccess><Lazy><Dashboard /></Lazy></RequireProjectsAccess>} />
                  <Route path="/progress" element={<Lazy><WorkProgress /></Lazy>} />
                  <Route element={<LeavePermissionLayout />}>
                    <Route path="/leave" element={<Lazy><LeavePortal /></Lazy>} />
                    <Route path="/permission" element={<Lazy><PermissionPortal /></Lazy>} />
                    <Route path="/leave-annual" element={<OwnerOnly><Lazy><AnnualRecord /></Lazy></OwnerOnly>} />
                  </Route>
                  <Route element={<SectionTabs tabs={WORK_ATTENDANCE_TABS} ariaLabel="Work and attendance" />}>
                    <Route path="/reports" element={<Lazy><WorkReport /></Lazy>} />
                    <Route path="/weekend-attendance" element={<Lazy><WeekendAttendance /></Lazy>} />
                  </Route>
                  <Route
                    path="/weekend-attendance/dashboard"
                    element={<OwnerOrAdmin><Lazy><WeekendAttendanceDashboard /></Lazy></OwnerOrAdmin>}
                  />
                  <Route element={<SectionTabs tabs={TEAM_HUB_TABS} ariaLabel="Team hub" />}>
                    <Route path="/employee-hub" element={<OwnerOnly><Lazy><EmployeeHub /></Lazy></OwnerOnly>} />
                    <Route path="/hours-dashboard" element={<OwnerOrLead><Lazy><WorkHoursDashboard /></Lazy></OwnerOrLead>} />
                  </Route>
                  <Route path="/messages" element={<Lazy><Messages /></Lazy>} />
                  <Route path="/my-documents" element={<OwnerOrLead><Lazy><MyDocuments /></Lazy></OwnerOrLead>} />
                  <Route path="/vault" element={<OwnerOnly><Lazy><Vault /></Lazy></OwnerOnly>} />
                  <Route path="/documents" element={<Lazy><DocumentManager /></Lazy>} />
                  <Route path="/owner-mail" element={<OwnerOnly><Lazy><OwnerMail /></Lazy></OwnerOnly>} />
                </Route>

                <Route path="*" element={<Lazy><NotFound /></Lazy>} />
              </Routes>

              <Toaster />
              <ConfirmHost />
            </div>
          </BrowserRouter>
          </NotificationsProvider>
        </WebSocketProvider>
      </ThemeProvider>         
    </AuthProvider>
  );
}

export default App;