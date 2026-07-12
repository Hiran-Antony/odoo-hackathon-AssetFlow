"use client";

import { useCallback, useEffect, useState } from "react";
import { UserMinus, AlertTriangle, CheckCircle2 } from "lucide-react";
import { api, fmtDate, useUser } from "@/lib/client";
import { StatusPill, Modal, EmptyState, Spinner, Toast, useToast } from "@/components/ui";

type Employee = { id: string; name: string; email: string; role: string };
type Item = { id: string; status: string; asset: { id: string; tag: string; name: string } };
type Case = {
  id: string; status: string; lastWorkingDay: string; createdAt: string; completedAt: string | null;
  urgency: "normal" | "urgent" | "overdue" | null; daysRemaining: number | null;
  totalAssets: number; returnedAssets: number;
  user: { id: string; name: string; email: string; department: { name: string } | null };
  initiatedBy: { name: string };
  items: Item[];
};

const URGENCY_COLOR: Record<string, string> = { normal: "#6366F1", urgent: "#F59E0B", overdue: "#EF4444" };

export default function OffboardingPage() {
  const { user } = useUser();
  const { toast, show } = useToast();
  const [cases, setCases] = useState<Case[] | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [startOpen, setStartOpen] = useState(false);
  const [tab, setTab] = useState<"ACTIVE" | "ALL">("ACTIVE");

  const load = useCallback(() => {
    api<{ cases: Case[] }>("/api/offboarding").then((r) => r.ok && setCases(r.data.cases));
    api<{ employees: Employee[] }>("/api/org/employees").then((r) => r.ok && setEmployees(r.data.employees));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [load]);

  const canInitiate = user && ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"].includes(user.role);
  const visibleCases = (cases ?? []).filter((c) => tab === "ALL" || c.status === "ACTIVE");

  async function cancelCase(id: string) {
    const r = await api<{ error?: string }>(`/api/offboarding/${id}`, { method: "PATCH", body: JSON.stringify({ action: "cancel" }) });
    if (r.ok) { show("Offboarding case cancelled"); load(); }
    else show(r.data.error ?? "Failed", "error");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Offboarding Asset Recovery</h1>
          <p className="text-sm text-slate-400">Starting a case auto-finds every asset an employee holds and tracks their return.</p>
        </div>
        {canInitiate && (
          <button className="btn-primary" onClick={() => setStartOpen(true)}>
            <UserMinus size={15} /> Start offboarding
          </button>
        )}
      </div>

      <div className="flex gap-2">
        <button className={tab === "ACTIVE" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("ACTIVE")}>Active cases</button>
        <button className={tab === "ALL" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("ALL")}>All history</button>
      </div>

      {!cases ? <Spinner /> : visibleCases.length === 0 ? (
        <div className="card"><EmptyState text="No offboarding cases." /></div>
      ) : (
        <div className="space-y-4">
          {visibleCases.map((c) => {
            const pct = c.totalAssets > 0 ? Math.round((c.returnedAssets / c.totalAssets) * 100) : 100;
            const uc = c.urgency ? URGENCY_COLOR[c.urgency] : "#64748B";
            return (
              <div key={c.id} className="card" style={{ borderLeft: `3px solid ${uc}` }}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">{c.user.name} <span className="text-xs font-normal text-slate-400">({c.user.department?.name ?? "Unassigned"})</span></h2>
                    <p className="text-xs text-slate-400">
                      Last working day: {fmtDate(c.lastWorkingDay)}
                      {c.status === "ACTIVE" && c.daysRemaining != null && (
                        <span className="ml-2 font-semibold" style={{ color: uc }}>
                          {c.daysRemaining < 0 ? `${Math.abs(c.daysRemaining)}d overdue` : c.daysRemaining === 0 ? "Today" : `${c.daysRemaining}d remaining`}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">Initiated by {c.initiatedBy.name}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.status === "COMPLETED" && <span className="flex items-center gap-1 text-xs font-bold text-success"><CheckCircle2 size={14} /> COMPLETE</span>}
                    {c.status === "CANCELLED" && <StatusPill status="RETIRED" />}
                    {c.status === "ACTIVE" && c.urgency === "overdue" && (
                      <span className="flex items-center gap-1 text-xs font-bold text-danger"><AlertTriangle size={12} /> OVERDUE</span>
                    )}
                    {c.status === "ACTIVE" && canInitiate && (
                      <button className="btn-ghost text-xs" onClick={() => cancelCase(c.id)}>Cancel</button>
                    )}
                  </div>
                </div>

                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-xs text-slate-400">
                    <span>{c.returnedAssets}/{c.totalAssets} assets recovered</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded bg-white/5">
                    <div className="h-full transition-all" style={{ width: `${pct}%`, backgroundColor: c.status === "COMPLETED" ? "#10B981" : uc }} />
                  </div>
                </div>

                {c.items.length > 0 && (
                  <ul className="mt-3 divide-y divide-line">
                    {c.items.map((i) => (
                      <li key={i.id} className="flex items-center justify-between py-1.5 text-sm">
                        <span><span className="font-mono text-xs text-primary">{i.asset.tag}</span> {i.asset.name}</span>
                        <span className={`text-xs font-bold ${i.status === "RETURNED" ? "text-success" : "text-warning"}`}>{i.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canInitiate && (
        <StartModal
          open={startOpen}
          onClose={() => setStartOpen(false)}
          employees={employees}
          onDone={() => { setStartOpen(false); show("Offboarding started — asset recovery checklist created"); load(); }}
        />
      )}
      {toast && <Toast {...toast} />}
    </div>
  );
}

function StartModal({ open, onClose, employees, onDone }: { open: boolean; onClose: () => void; employees: Employee[]; onDone: () => void }) {
  const [userId, setUserId] = useState("");
  const [lastWorkingDay, setLastWorkingDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<{ error?: string }>("/api/offboarding", { method: "POST", body: JSON.stringify({ userId, lastWorkingDay }) });
    setBusy(false);
    if (r.ok) { setUserId(""); setLastWorkingDay(""); onDone(); }
    else setError(r.data.error ?? "Failed");
  }

  return (
    <Modal open={open} onClose={onClose} title="Start offboarding">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="label">Employee</label>
          <select className="input" value={userId} onChange={(e) => setUserId(e.target.value)} required>
            <option value="">Select employee…</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.email})</option>)}
          </select>
        </div>
        <div>
          <label className="label">Last working day</label>
          <input className="input" type="date" value={lastWorkingDay} onChange={(e) => setLastWorkingDay(e.target.value)} required />
        </div>
        <p className="text-xs text-slate-400">
          Every asset currently allocated to this employee will be added to a recall checklist automatically.
        </p>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>{busy ? "Starting…" : "Start offboarding"}</button>
      </form>
    </Modal>
  );
}
