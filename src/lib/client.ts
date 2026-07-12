"use client";

import { useEffect, useState } from "react";
import type { SessionUser } from "./auth";

export async function api<T = unknown>(
  path: string,
  options?: RequestInit
): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  // A present-but-invalid/expired session cookie passes middleware (which only checks
  // presence) but fails every API call — without this, dashboard pages get stuck on
  // an infinite loading spinner instead of sending the user back to log in.
  if (res.status === 401 && typeof window !== "undefined") {
    const p = window.location.pathname;
    if (!p.startsWith("/login") && !p.startsWith("/signup")) {
      window.location.href = "/login";
    }
  }
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

export function useUser() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api<{ user: SessionUser | null }>("/api/auth/me").then((r) => {
      setUser(r.data.user ?? null);
      setLoading(false);
    });
  }, []);
  return { user, loading };
}

export const fmtDate = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

export const fmtDateTime = (d: string | Date | null | undefined) =>
  d
    ? new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "—";
