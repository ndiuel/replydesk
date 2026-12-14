import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, getStoredWorkspaceId, storeWorkspaceId } from "../lib/api";

export type Role = "owner" | "admin" | "agent" | "viewer";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatar_color: string;
  created_at?: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  plan: string;
  settings: Record<string, any>;
  role: Role;
}

interface MeResponse {
  user: AuthUser;
  workspaces: WorkspaceSummary[];
  workspaceId?: string | null;
  demo?: boolean;
}

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  workspaceName: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  workspaces: WorkspaceSummary[];
  workspace: WorkspaceSummary | null;
  workspaceId: string | null;
  role: Role | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginDemo: () => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  switchWorkspace: (id: string) => void;
  setSession: (payload: MeResponse) => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // Immediate session state so route guards see the signed-in user in the same render
  // that navigate() runs after login (the query cache update alone can lag one render).
  const [sessionData, setSessionData] = useState<MeResponse | null>(null);
  const meQuery = useQuery<MeResponse | null>({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<MeResponse>("/auth/me", { workspaceId: null });
      } catch (err: any) {
        if (err?.status === 401 || err?.status === 403) return null;
        throw err;
      }
    },
    retry: false,
    staleTime: 20_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const onUnauthorized = () => {
      setSessionData(null);
      queryClient.setQueryData(["me"], null);
    };
    window.addEventListener("rd:unauthorized", onUnauthorized);
    return () => window.removeEventListener("rd:unauthorized", onUnauthorized);
  }, [queryClient]);

  const data = meQuery.data ?? sessionData ?? null;
  const workspaces = data?.workspaces ?? [];
  const stored = getStoredWorkspaceId();
  const activeWorkspace = workspaces.find((w) => w.id === stored) ?? workspaces[0] ?? null;
  const activeId = activeWorkspace?.id ?? null;
  if (activeId !== stored) storeWorkspaceId(activeId);

  const setSession = useCallback(
    (payload: MeResponse) => {
      queryClient.clear();
      const preferred =
        (payload.workspaceId && payload.workspaces.find((w) => w.id === payload.workspaceId)?.id) ||
        payload.workspaces.find((w) => w.id === getStoredWorkspaceId())?.id ||
        payload.workspaces[0]?.id ||
        null;
      storeWorkspaceId(preferred);
      setSessionData({ user: payload.user, workspaces: payload.workspaces });
      queryClient.setQueryData(["me"], { user: payload.user, workspaces: payload.workspaces });
    },
    [queryClient],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const payload = await api<MeResponse>("/auth/login", { method: "POST", body: { email, password }, workspaceId: null });
      const storedId = getStoredWorkspaceId();
      setSession({ ...payload, workspaceId: payload.workspaces.find((w) => w.id === storedId)?.id ?? payload.workspaces[0]?.id ?? null });
    },
    [setSession],
  );

  const loginDemo = useCallback(async () => {
    const payload = await api<MeResponse>("/auth/demo", { method: "POST", workspaceId: null });
    setSession({ ...payload, workspaceId: payload.workspaces.find((w) => w.slug === "hearth-and-home")?.id ?? payload.workspaces[0]?.id ?? null });
  }, [setSession]);

  const register = useCallback(
    async (input: RegisterInput) => {
      const payload = await api<MeResponse>("/auth/register", { method: "POST", body: input, workspaceId: null });
      setSession(payload);
    },
    [setSession],
  );

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST", workspaceId: null });
    } catch {
      /* clear anyway */
    }
    storeWorkspaceId(null);
    setSessionData(null);
    queryClient.clear();
    queryClient.setQueryData(["me"], null);
  }, [queryClient]);

  const switchWorkspace = useCallback(
    (id: string) => {
      if (!workspaces.some((w) => w.id === id)) return;
      storeWorkspaceId(id);
      queryClient.invalidateQueries();
    },
    [queryClient, workspaces],
  );

  const refreshMe = useCallback(async () => {
    await meQuery.refetch();
  }, [meQuery]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: data?.user ?? null,
      workspaces,
      workspace: activeWorkspace,
      workspaceId: activeId,
      role: activeWorkspace?.role ?? null,
      loading: meQuery.isLoading,
      login,
      loginDemo,
      register,
      logout,
      switchWorkspace,
      setSession,
      refreshMe,
    }),
    [data?.user, workspaces, activeWorkspace, activeId, meQuery.isLoading, login, loginDemo, register, logout, switchWorkspace, setSession, refreshMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
