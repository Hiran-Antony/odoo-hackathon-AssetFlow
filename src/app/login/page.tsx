"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/client";
import { AuthShell } from "@/components/AuthShell";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<{ error?: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (r.ok) {
      router.push("/dashboard");
      router.refresh();
    } else {
      setError(r.data.error ?? "Login failed");
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <h2 className="mb-1 text-2xl font-bold">Welcome back</h2>
      <p className="mb-6 text-sm text-slate-400">Sign in to your AssetFlow workspace</p>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Email</label>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label className="label">Password</label>
            <Link href="/forgot-password" className="text-xs text-primary hover:underline" tabIndex={-1}>
              Forgot password?
            </Link>
          </div>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>
          {busy ? "Entering system…" : "Sign in"}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-400">
        No account? <Link href="/signup" className="text-primary hover:underline">Sign up</Link>
      </p>
      <div className="mt-6 rounded-lg border border-line bg-bg p-3 text-xs text-slate-500">
        <p className="mb-1 font-semibold text-slate-400">Demo logins</p>
        <p>admin@assetflow.com / admin123 · manager@assetflow.com / manager123</p>
        <p>head@assetflow.com / head123 · employee1@assetflow.com / emp123</p>
      </div>
    </AuthShell>
  );
}
