"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { apiRequest, type AuthSessionData } from "@/lib/api";

interface AuthContextValue {
  auth: AuthSessionData | null;
  loading: boolean;
  setAuth: (next: AuthSessionData | null) => void;
  refreshAuth: () => Promise<AuthSessionData | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  initialAuth,
  children,
}: {
  initialAuth: AuthSessionData | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [prevInitialAuth, setPrevInitialAuth] = useState<AuthSessionData | null>(initialAuth);
  const [auth, setAuth] = useState<AuthSessionData | null>(initialAuth);
  const [loading, setLoading] = useState(false);

  if (prevInitialAuth !== initialAuth) {
    setPrevInitialAuth(initialAuth);
    setAuth(initialAuth);
  }

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<AuthSessionData>("/api/auth/me");
      setAuth(data);
      return data;
    } catch {
      setAuth(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } finally {
      setAuth(null);
      router.push("/login");
      router.refresh();
    }
  }, [router]);

  const value = useMemo(
    () => ({ auth, loading, setAuth, refreshAuth, logout }),
    [auth, loading, refreshAuth, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
