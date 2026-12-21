import { createContext, useContext, useEffect, useState, useCallback, useMemo, ReactNode } from "react";
import api from "@/lib/api";

// ✅ Role must match exactly what the backend sends in the login response
export type Role = "OWNER" | "USER" | "ADMIN" | "MANAGER" | "LEAD";


interface AuthState {
  token: string | null;
  role: Role | null;
  name: string | null;
  // Custom display title set by an admin via Employee Management (e.g.
  // "Senior Checker"). Null/empty means the UI should fall back to
  // displaying the system `role` instead. See displayRole() below.
  roleName: string | null;
}

interface AuthContextValue extends AuthState {
  login: (token: string, role: Role, name: string, roleName?: string | null) => void;
  logout: () => void;
  // What the navbar/profile chip should actually render: the custom role
  // name if set, otherwise the system role. Kept here so every consumer
  // (sidebar, headers, etc.) applies the same fallback rule consistently.
  displayRole: string | null;
  // Re-fetches the current user's profile from the server and updates
  // roleName in context + localStorage. Call this after an admin edits an
  // employee's Role Name, or whenever the navbar should pick up the latest
  // value (e.g. on app/sidebar mount) without requiring a fresh login.
  refreshRoleName: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const readState = (): AuthState => ({
  token: localStorage.getItem("token"),
  role: (localStorage.getItem("role") as Role) || null,
  name: localStorage.getItem("name"),
  roleName: localStorage.getItem("roleName"),
});

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<AuthState>(readState);

  // Keep state in sync if another tab logs in/out
  useEffect(() => {
    // Only update when something really changed, so other tabs' unrelated storage writes
    // don't re-render the whole app.
    const sync = () =>
      setState((prev) => {
        const next = readState();
        return prev.token === next.token &&
          prev.role === next.role &&
          prev.name === next.name &&
          prev.roleName === next.roleName
          ? prev
          : next;
      });
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const login = useCallback((token: string, role: Role, name: string, roleName?: string | null) => {
    localStorage.setItem("token", token);
    localStorage.setItem("role", role);
    localStorage.setItem("name", name);
    if (roleName) {
      localStorage.setItem("roleName", roleName);
    } else {
      localStorage.removeItem("roleName");
    }
    setState({ token, role, name, roleName: roleName ?? null });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("name");
    localStorage.removeItem("roleName");
    setState({ token: null, role: null, name: null, roleName: null });
  }, []);

  const refreshRoleName = useCallback(async () => {
    if (!localStorage.getItem("token")) return;
    try {
      const { data } = await api.get("/profile/me");
      const nextRoleName: string | null = data?.roleName || null;
      if (nextRoleName) {
        localStorage.setItem("roleName", nextRoleName);
      } else {
        localStorage.removeItem("roleName");
      }
      setState((prev) => ({ ...prev, roleName: nextRoleName }));
    } catch {
      // Non-fatal — the navbar just keeps showing whatever it already has
      // (login-time roleName, or falls back to the system role).
    }
  }, []);

  const displayRole = state.roleName && state.roleName.trim() !== "" ? state.roleName : state.role;

  // One stable object: components only re-render when the login details really change.
  const value = useMemo(
    () => ({ ...state, login, logout, displayRole, refreshRoleName }),
    [state, login, logout, displayRole, refreshRoleName]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};