"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/client";
import { AuthShell } from "@/components/AuthShell";

function ResetForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  if (!token) {
    return (
      <div className="text-center text-sm">
        <p className="text-danger mb-4">Invalid or missing reset token.</p>
        <Link href="/forgot-password" className="text-primary hover:underline">Request a new link</Link>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    setError("");
    const r = await api<{ error?: string }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword: password }),
    });
    setBusy(false);
    if (r.ok) {
      setDone(true);
    } else {
      setError(r.data.error ?? "Failed to reset password");
    }
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <div className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">
          Your password has been successfully reset!
        </div>
        <Link href="/login" className="btn-primary w-full justify-center">
          Continue to Login
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label">New Password</label>
        <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required minLength={6} />
      </div>
      <div>
        <label className="label">Confirm Password</label>
        <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" required minLength={6} />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full justify-center" disabled={busy || password.length < 6}>
        {busy ? "Updating…" : "Update Password"}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell>
      <h2 className="mb-1 text-2xl font-bold">Set New Password</h2>
      <p className="mb-6 text-sm text-slate-400">Please enter your new password below.</p>
      <Suspense fallback={<div className="text-center text-sm text-slate-500">Loading...</div>}>
        <ResetForm />
      </Suspense>
    </AuthShell>
  );
}
