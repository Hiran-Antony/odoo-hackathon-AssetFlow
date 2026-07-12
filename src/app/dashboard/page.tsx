"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, fmtDateTime, useUser } from "@/lib/client";
import { CountUp, Spinner, EmptyState } from "@/components/ui";
import { Sparkles, Shield, X } from "lucide-react";

type Kpi = { key: string; label: string; value: number; danger?: boolean };
type Alerts = {
  overdue: { id: string; asset: string; holder: string; expectedReturn: string; overdueDays: number }[];
  pendingApprovals: { id: string; kind: string; label: string }[];
};
type Log = { id: string; action: string; createdAt: string; user: { name: string } };
type MaintAlert = {
  id: string;
  alertType: string;
  priority: string;
  recommendation: string;
  actionByDate: string | null;
  asset: { id: string; tag: string; name: string };
};

const PRIORITY_COLOR: Record<string, string> = {
  High: "#EF4444",
  Medium: "#F59E0B",
  Low: "#10B981",
};

export default function DashboardPage() {
  const { user } = useUser();
  const [kpis, setKpis] = useState<Kpi[] | null>(null);
  const [scope, setScope] = useState("");
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);

  // AI Maintenance state
  const [maintAlerts, setMaintAlerts] = useState<MaintAlert[]>([]);
  const [maintLoading, setMaintLoading] = useState(false);
  const [scanCooldown, setScanCooldown] = useState(false);
  const [maintSummary, setMaintSummary] = useState("");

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

  // Load existing maintenance alerts on mount
  useEffect(() => {
    api<{ alerts: MaintAlert[] }>("/api/ai/predict-maintenance").then((r) => {
      if (r.ok && r.data.alerts) setMaintAlerts(r.data.alerts);
    }).catch(() => {});
  }, []);

  async function runMaintScan() {
    if (scanCooldown) return;
    setMaintLoading(true);
    setScanCooldown(true);
    setMaintSummary("");
    try {
      const r = await api<{ alerts: { asset_id: string; asset_name: string; alert_type: string; priority: string; recommendation: string; action_by_date?: string }[]; summary: string; source: string }>("/api/ai/predict-maintenance", {
        method: "POST",
      });
      if (r.ok) {
        setMaintSummary(r.data.summary);
        // Refresh alerts from DB
        const fresh = await api<{ alerts: MaintAlert[] }>("/api/ai/predict-maintenance");
        if (fresh.ok) setMaintAlerts(fresh.data.alerts);
      }
    } catch {
      // silently fail
    }
    setMaintLoading(false);
    setTimeout(() => setScanCooldown(false), 60000); // 60s cooldown
  }

  async function dismissAlert(alertId: string) {
    const r = await api<{ ok: boolean }>("/api/ai/dismiss-alert", {
      method: "POST",
      body: JSON.stringify({ alertId }),
    });
    if (r.ok) {
      setMaintAlerts((prev) => prev.filter((a) => a.id !== alertId));
    }
  }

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

      {/* AI MAINTENANCE QUEUE */}
      <div className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold">
            <Shield size={16} className="text-primary" />
            AI Maintenance Queue
          </h2>
          <button
            className="btn-ghost text-xs"
            onClick={runMaintScan}
            disabled={scanCooldown || maintLoading}
          >
            <Sparkles size={13} className="text-primary" />
            {maintLoading ? "Scanning…" : scanCooldown ? "Cooldown…" : "Run AI Scan"}
          </button>
        </div>

        {maintLoading && (
          <div className="mb-3 flex items-center gap-2 text-xs text-slate-400">
            <div className="h-3 w-3 animate-spin rounded-full border border-line border-t-primary" />
            Analyzing all assets with AI…
          </div>
        )}

        {maintSummary && (
          <p className="mb-3 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary">
            <Sparkles size={12} className="mr-1 inline" /> {maintSummary}
          </p>
        )}

        {maintAlerts.length > 0 ? (
          <ul className="space-y-2">
            {maintAlerts.slice(0, 5).map((a) => {
              const pc = PRIORITY_COLOR[a.priority] ?? "#64748B";
              return (
                <li key={a.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm" style={{ borderColor: `${pc}44`, backgroundColor: `${pc}08` }}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-primary">{a.asset.tag}</span>
                      <span className="font-medium">{a.asset.name}</span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        style={{ backgroundColor: `${pc}22`, color: pc }}
                      >
                        {a.priority}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400 truncate">{a.recommendation}</p>
                    <p className="text-[10px] text-slate-500">{a.alertType}{a.actionByDate ? ` · Action by: ${a.actionByDate}` : ""}</p>
                  </div>
                  <button
                    className="ml-2 shrink-0 rounded p-1 text-slate-500 hover:bg-white/10 hover:text-slate-300"
                    onClick={() => dismissAlert(a.id)}
                    title="Dismiss"
                  >
                    <X size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState text={maintLoading ? "Scanning…" : "No maintenance alerts. All assets healthy."} />
        )}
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
