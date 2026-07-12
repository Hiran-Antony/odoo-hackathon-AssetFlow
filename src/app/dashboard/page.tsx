"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, fmtDateTime, useUser } from "@/lib/client";
import { CountUp, Spinner, EmptyState } from "@/components/ui";

type Kpi = { key: string; label: string; value: number; danger?: boolean };
type Alerts = {
  overdue: { id: string; asset: string; holder: string; expectedReturn: string; overdueDays: number }[];
  pendingApprovals: { id: string; kind: string; label: string }[];
};
type Log = { id: string; action: string; createdAt: string; user: { name: string } };

export default function DashboardPage() {
  const { user } = useUser();
  const [kpis, setKpis] = useState<Kpi[] | null>(null);
  const [scope, setScope] = useState("");
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);

  useEffect(() => {
    const load = () => {
      api<{ kpis: Kpi[]; scope: string }>("/api/dashboard/kpis").then((r) => {
        if (r.ok) { setKpis(r.data.kpis); setScope(r.data.scope); }
      });
      api<Alerts>("/api/dashboard/alerts").then((r) => r.ok && setAlerts(r.data));
      api<{ logs: Log[] }>("/api/activity").then((r) => r.ok && setLogs(r.data.logs.slice(0, 10)));
    };
    load();
    const id = setInterval(load, 30000); // live dashboard
    return () => clearInterval(id);
  }, []);

  if (!kpis) return <Spinner />;

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <span className="text-xs uppercase tracking-wide text-slate-500">{scope} view · refreshes live</span>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.key} className={`card ${k.danger && k.value > 0 ? "pulse-danger border-danger/40" : ""}`}>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{k.label}</p>
            <p className={`mt-1 text-3xl font-bold ${k.danger && k.value > 0 ? "text-danger" : ""}`}>
              <CountUp value={k.value} />
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-3 font-semibold text-danger">⚠ Overdue returns</h2>
          {alerts?.overdue.length ? (
            <ul className="space-y-2">
              {alerts.overdue.map((o) => (
                <li key={o.id} className="flex items-center justify-between rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm">
                  <div>
                    <p className="font-medium">{o.asset}</p>
                    <p className="text-xs text-slate-400">Held by {o.holder}</p>
                  </div>
                  <span className="font-bold text-danger">{o.overdueDays}d overdue</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState text="Nothing overdue. Clean sheet." />
          )}

          <h2 className="mb-3 mt-6 font-semibold text-warning">⏳ Pending approvals</h2>
          {alerts?.pendingApprovals.length ? (
            <ul className="space-y-2">
              {alerts.pendingApprovals.map((p) => (
                <li key={`${p.kind}-${p.id}`} className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm">
                  <Link href={p.kind === "TRANSFER" ? "/dashboard/allocations" : "/dashboard/maintenance"} className="hover:underline">
                    {p.label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState text="No approvals waiting." />
          )}
        </div>

        <div className="card">
          <h2 className="mb-3 font-semibold">Recent activity</h2>
          {logs.length ? (
            <ul className="space-y-3">
              {logs.map((l) => (
                <li key={l.id} className="fade-up flex gap-3 text-sm">
                  <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  <div>
                    <p className="text-slate-200">
                      <span className="font-medium">{l.user.name}</span> — {l.action}
                    </p>
                    <p className="text-xs text-slate-500">{fmtDateTime(l.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState text="No activity yet." />
          )}
        </div>
      </div>

      {user && ["ADMIN", "ASSET_MANAGER"].includes(user.role) && (
        <div className="card">
          <h2 className="mb-3 font-semibold">Quick actions</h2>
          <div className="flex flex-wrap gap-3">
            <Link href="/dashboard/assets" className="btn-primary">Register asset</Link>
            <Link href="/dashboard/allocations" className="btn-ghost">Allocate asset</Link>
            <Link href="/dashboard/audits" className="btn-ghost">Start audit cycle</Link>
            {user.role === "ADMIN" && <Link href="/dashboard/admin" className="btn-ghost">Manage organization</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
