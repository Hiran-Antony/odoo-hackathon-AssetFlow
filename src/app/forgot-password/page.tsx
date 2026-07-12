"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import { AuthShell } from "@/components/AuthShell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<{ error?: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    setBusy(false);
    if (r.ok) {
      setDone(true);
    } else {
      setError(r.data.error ?? "Failed to request password reset");
    }
  }

  return (
    <AuthShell>
      <h2 className="mb-1 text-2xl font-bold">Reset Password</h2>
      <p className="mb-6 text-sm text-slate-400">Enter your email to receive a reset link</p>
      
      {done ? (
        <div className="space-y-4 text-center">
          <div className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">
            If an account exists for <b>{email}</b>, we&apos;ve generated a reset link. Check the server console (this is a hackathon demo)!
          </div>
          <Link href="/login" className="btn-primary w-full justify-center">
            Return to Login
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required />
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button className="btn-primary w-full justify-center" disabled={busy}>
            {busy ? "Sending…" : "Send Reset Link"}
          </button>
          <div className="mt-4 text-center text-sm text-slate-400">
            Remembered it? <Link href="/login" className="text-primary hover:underline">Sign in</Link>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
