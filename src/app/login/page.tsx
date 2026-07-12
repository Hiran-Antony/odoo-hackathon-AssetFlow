"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // We are using the credentials provider from next-auth for standard login
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });
    
    if (res?.error) {
      setError("Invalid credentials");
      setBusy(false);
    } else {
      // Bridge the NextAuth session into the assetflow_token cookie every
      // API route actually reads (getSessionUser() in src/lib/auth.ts) —
      // without this, the dashboard loads but every API call 401s.
      await fetch("/api/auth/sync");
      router.push("/dashboard");
      router.refresh();
    }
  }

  return (
    <AuthShell>
      <h2 className="mb-1 text-2xl font-bold">Welcome back</h2>
      <p className="mb-6 text-sm text-slate-400">Sign in to your AssetFlow workspace</p>

      <button 
        onClick={() => signIn('google', { callbackUrl: '/sync' })}
        className="mb-6 btn-primary w-full justify-center flex items-center gap-2 bg-white text-black hover:bg-slate-100"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
          <g transform="matrix(1, 0, 0, 1, 27.009001, -39.238998)">
            <path fill="#4285F4" d="M -3.264 51.509 C -3.264 50.719 -3.334 49.969 -3.454 49.239 L -14.754 49.239 L -14.754 53.749 L -8.284 53.749 C -8.574 55.229 -9.424 56.479 -10.684 57.329 L -10.684 60.329 L -6.824 60.329 C -4.564 58.239 -3.264 55.159 -3.264 51.509 Z"/>
            <path fill="#34A853" d="M -14.754 63.239 C -11.514 63.239 -8.804 62.159 -6.824 60.329 L -10.684 57.329 C -11.764 58.049 -13.134 58.489 -14.754 58.489 C -17.884 58.489 -20.534 56.379 -21.484 53.529 L -25.464 53.529 L -25.464 56.619 C -23.494 60.539 -19.444 63.239 -14.754 63.239 Z"/>
            <path fill="#FBBC05" d="M -21.484 53.529 C -21.734 52.809 -21.864 52.039 -21.864 51.239 C -21.864 50.439 -21.724 49.669 -21.484 48.949 L -21.484 45.859 L -25.464 45.859 C -26.284 47.479 -26.754 49.299 -26.754 51.239 C -26.754 53.179 -26.284 54.999 -25.464 56.619 L -21.484 53.529 Z"/>
            <path fill="#EA4335" d="M -14.754 43.989 C -12.984 43.989 -11.404 44.599 -10.154 45.789 L -6.734 42.369 C -8.804 40.429 -11.514 39.239 -14.754 39.239 C -19.444 39.239 -23.494 41.939 -25.464 45.859 L -21.484 48.949 C -20.534 46.099 -17.884 43.989 -14.754 43.989 Z"/>
          </g>
        </svg>
        Sign in with Google
      </button>

      <div className="flex items-center gap-3 mb-6 text-sm text-slate-500">
        <div className="h-[1px] flex-1 bg-line"></div>
        <span>or</span>
        <div className="h-[1px] flex-1 bg-line"></div>
      </div>

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Email (Mock Users)</label>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@assetflow.com" required />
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
