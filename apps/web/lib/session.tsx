"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

import { apiFetch } from "./api";

export type SessionData = {
  authenticated: boolean;
  csrfToken?: string;
  user?: {
    id: string;
    email: string;
    name: string;
    emailVerifiedAt: string | null;
    isInstanceAdmin: boolean;
    preferences: Record<string, unknown>;
  };
  memberships?: Array<{
    id: string;
    workspaceId: string;
    workspaceName: string;
    workspaceSlug: string;
    role: {
      id: string;
      key: string;
      name: string;
      permissions: string[];
    };
  }>;
};

type SessionContextValue = {
  activeWorkspaceId: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
  session: SessionData | null;
  setActiveWorkspaceId: (workspaceId: string) => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<SessionData>("/auth/me");
      setSession(data);

      const storedWorkspaceId = window.localStorage.getItem("openstream.activeWorkspaceId");
      const nextWorkspaceId =
        storedWorkspaceId && data.memberships?.some((item) => item.workspaceId === storedWorkspaceId)
          ? storedWorkspaceId
          : data.memberships?.[0]?.workspaceId ?? null;

      setActiveWorkspaceIdState(nextWorkspaceId);
      if (nextWorkspaceId) {
        window.localStorage.setItem("openstream.activeWorkspaceId", nextWorkspaceId);
      }
    } catch {
      setSession({ authenticated: false });
      setActiveWorkspaceIdState(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const setActiveWorkspaceId = (workspaceId: string) => {
    setActiveWorkspaceIdState(workspaceId);
    window.localStorage.setItem("openstream.activeWorkspaceId", workspaceId);
  };

  const value = useMemo(
    () => ({
      session,
      loading,
      refresh,
      activeWorkspaceId,
      setActiveWorkspaceId
    }),
    [session, loading, activeWorkspaceId]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);

  if (!context) {
    throw new Error("useSession must be used within SessionProvider.");
  }

  return context;
}
