"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Clock, Hash } from "lucide-react";
import { api, fmtDate, useUser } from "@/lib/client";
import { StatusPill, Spinner, EmptyState, Toast, useToast, Modal } from "@/components/ui";

type Asset = { id: string; tag: string; name: string; status: string };
type Employee = { id: string; name: string; email: string; role: string };
type Conflict = {
  available: boolean; status: string;
  heldBy: { id: string; name: string; department: string | null; since: string; expectedReturn: string | null; overdueDays: number } | null;
};
type Allocation = {
  id: string; status: string; expectedReturn: string | null; createdAt: string;
  asset: Asset; user: { id: string; name: string };
};
type Transfer = {
  id: string; status: string; createdAt: string; queuePosition: number | null;
  counterOfferDate: string | null; notes: string | null;
  asset: Asset; fromUserName: string; toUserName: string; toUserId: string;
};

export default function AllocationsPage() {
  const { user } = useUser();
  const { toast, show } = useToast();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [allocations, setAllocations] = useState<Allocation[] | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);

  const [assetId, setAssetId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [expectedReturn, setExpectedReturn] = useState("");
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [busy, setBusy] = useState(false);
  const [counterOfferModal, setCounterOfferModal] = useState<Transfer | null>(null);
  const [counterDate, setCounterDate] = useState("");
  const [counterNotes, setCounterNotes] = useState("");

  const load = useCallback(() => {
    api<{ assets: Asset[] }>("/api/assets").then((r) => r.ok && setAssets(r.data.assets));
    api<{ employees: Employee[] }>("/api/org/employees").then((r) => r.ok && setEmployees(r.data.employees));
    api<{ allocations: Allocation[] }>("/api/allocations?active=true").then((r) => r.ok && setAllocations(r.data.allocations));
    api<{ transfers: Transfer[] }>("/api/transfers").then((r) => r.ok && setTransfers(r.data.transfers));
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setConflict(null);
    if (!assetId) return;
    api<Conflict>(`/api/allocations/check?assetId=${assetId}`).then((r) => {
      if (r.ok && !r.data.available) setConflict(r.data);
    });
  }, [assetId]);

  const canAllocate = user && ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"].includes(user.role);
  const canApprove = canAllocate;

  async function allocate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api<{ error?: string }>("/api/allocations", {
      method: "POST",
      body: JSON.stringify({ assetId, userId: employeeId, expectedReturn: expectedReturn || undefined }),
    });
    setBusy(false);
    if (r.ok) {
      show("Asset allocated");
      setAssetId(""); setEmployeeId(""); setExpectedReturn(""); setConflict(null);
      load();
    } else show(r.data.error ?? "Allocation failed", "error");
  }

  async function requestTransfer() {
    if (!conflict?.heldBy) return;
    const r = await api<{ error?: string; isQueued?: boolean; queuePosition?: number }>("/api/transfers", {
      method: "POST",
      body: JSON.stringify({ assetId, toUserId: employeeId || undefined }),
    });
    if (r.ok) {
      show(r.data.isQueued
        ? `Added to transfer queue at position #${r.data.queuePosition}`
        : "Transfer request created");
      load();
    }
    else show(r.data.error ?? "Failed", "error");
  }

  async function decideTransfer(id: string, action: "APPROVED" | "REJECTED") {
    const r = await api<{ error?: string }>(`/api/transfers/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ action }),
    });
    if (r.ok) { show(`Transfer ${action.toLowerCase()}`); load(); }
    else show(r.data.error ?? "Failed", "error");
  }

  async function submitCounterOffer() {
    if (!counterOfferModal || !counterDate) return;
    const r = await api<{ error?: string }>(`/api/transfers/${counterOfferModal.id}`, {
      method: "PATCH",
      body: JSON.stringify({ action: "COUNTER_OFFER", counterOfferDate: counterDate, notes: counterNotes }),
    });
    if (r.ok) { show("Counter-offer sent"); setCounterOfferModal(null); setCounterDate(""); setCounterNotes(""); load(); }
    else show(r.data.error ?? "Failed", "error");
  }

  async function markReturned(id: string) {
    const r = await api<{ error?: string }>(`/api/allocations/${id}/return`, {
      method: "POST",
      body: JSON.stringify({ conditionIn: "Good" }),
    });
    if (r.ok) { show("Marked returned — asset AVAILABLE again"); load(); }
    else show(r.data.error ?? "Failed", "error");
  }

  const transferStatusColor: Record<string, string> = {
    PENDING: "RESERVED",
    QUEUED: "ALLOCATED",
    APPROVED: "AVAILABLE",
    REJECTED: "LOST",
    COUNTER_OFFERED: "UNDER_MAINTENANCE",
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Allocation &amp; Transfer</h1>

      <div className="grid gap-6 lg:grid-cols-2">
        {canAllocate && (
          <div className="card">
            <h2 className="mb-3 font-semibold">Allocate asset</h2>
            <form onSubmit={allocate} className="space-y-3">
              <div>
                <label className="label">Asset</label>
                <select className="input" value={assetId} onChange={(e) => setAssetId(e.target.value)} required>
                  <option value="">Select asset…</option>
                  {assets.filter((a) => !["RETIRED", "DISPOSED", "LOST"].includes(a.status)).map((a) => (
                    <option key={a.id} value={a.id}>{a.tag} — {a.name} ({a.status})</option>
                  ))}
                </select>
              </div>

              {conflict && (
                <div className="fade-up rounded-lg border border-danger/40 bg-danger/10 p-4">
                  <p className="mb-2 flex items-center gap-2 font-semibold text-danger">
                    <AlertTriangle size={16} /> CONFLICT DETECTED
                  </p>
                  {conflict.heldBy ? (
                    <div className="text-sm text-slate-200">
                      <p>This asset is currently held by:</p>
                      <p className="mt-1 font-semibold">
                        👤 {conflict.heldBy.name}
                        {conflict.heldBy.department && <span className="text-slate-400"> ({conflict.heldBy.department})</span>}
                      </p>
                      <p className="text-xs text-slate-400">
                        Since {fmtDate(conflict.heldBy.since)}
                        {conflict.heldBy.expectedReturn && <> · expected return {fmtDate(conflict.heldBy.expectedReturn)}</>}
                      </p>
                      {conflict.heldBy.overdueDays > 0 && (
                        <p className="mt-1 font-bold text-danger">Overdue by {conflict.heldBy.overdueDays} days 🔴</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm">Asset status is <StatusPill status={conflict.status} /> — not allocatable.</p>
                  )}
                  {conflict.heldBy && (
                    <div className="mt-3 flex gap-2">
                      <button type="button" className="btn-primary" onClick={requestTransfer}>
                        Request Transfer <ArrowRight size={14} />
                      </button>
                      <button type="button" className="btn-ghost" onClick={() => { setAssetId(""); setConflict(null); }}>
                        Choose different
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="label">Employee</label>
                <select className="input" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
                  <option value="">Select employee…</option>
                  {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.email})</option>)}
                </select>
              </div>
              <div>
                <label className="label">Expected return date</label>
                <input className="input" type="date" value={expectedReturn} onChange={(e) => setExpectedReturn(e.target.value)} />
              </div>
              <button className="btn-primary w-full justify-center" disabled={busy || !!conflict}>
                {conflict ? "Blocked — resolve conflict above" : busy ? "Allocating…" : "Allocate"}
              </button>
            </form>
          </div>
        )}

        <div className="card">
          <h2 className="mb-3 font-semibold">Transfer requests</h2>
          {transfers.length === 0 ? <EmptyState text="No transfer requests." /> : (
            <ul className="space-y-2">
              {transfers.map((t) => (
                <li key={t.id} className="rounded-lg border border-line bg-bg p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">
                      <span className="font-mono text-xs text-primary">{t.asset.tag}</span> {t.asset.name}
                    </p>
                    <StatusPill status={transferStatusColor[t.status] ?? "RESERVED"} />
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {t.fromUserName} <ArrowRight size={11} className="inline" /> {t.toUserName} · {fmtDate(t.createdAt)}
                  </p>
                  {t.status === "QUEUED" && t.queuePosition && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-warning">
                      <Hash size={11} /> Queue position #{t.queuePosition} — waiting for approval
                    </p>
                  )}
                  {t.status === "COUNTER_OFFERED" && t.counterOfferDate && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-primary">
                      <Clock size={11} /> Counter-offer: suggested return by {fmtDate(t.counterOfferDate)}
                      {t.notes && <span className="ml-1 text-slate-400">— {t.notes}</span>}
                    </p>
                  )}
                  {t.status === "PENDING" && canApprove && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className="btn-success text-xs" onClick={() => decideTransfer(t.id, "APPROVED")}>Approve</button>
                      <button className="btn-danger text-xs" onClick={() => decideTransfer(t.id, "REJECTED")}>Reject</button>
                      <button className="btn-ghost text-xs" onClick={() => { setCounterOfferModal(t); setCounterDate(""); setCounterNotes(""); }}>
                        Counter-offer
                      </button>
                    </div>
                  )}
                  {t.status === "COUNTER_OFFERED" && canApprove && (
                    <div className="mt-2 flex gap-2">
                      <button className="btn-success text-xs" onClick={() => decideTransfer(t.id, "APPROVED")}>Accept & Approve</button>
                      <button className="btn-danger text-xs" onClick={() => decideTransfer(t.id, "REJECTED")}>Reject</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card overflow-x-auto p-0">
        <h2 className="p-4 pb-2 font-semibold">Active allocations</h2>
        {!allocations ? <Spinner /> : allocations.length === 0 ? <EmptyState text="No active allocations." /> : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Asset</th><th className="th">Holder</th><th className="th">Since</th>
                <th className="th">Expected return</th><th className="th">Status</th>
                {canAllocate && <th className="th" />}
              </tr>
            </thead>
            <tbody>
              {allocations.map((al) => {
                const overdue = al.expectedReturn && new Date(al.expectedReturn) < new Date();
                return (
                  <tr key={al.id} className={overdue ? "bg-danger/5" : ""}>
                    <td className="td"><span className="font-mono text-xs text-primary">{al.asset.tag}</span> {al.asset.name}</td>
                    <td className="td">{al.user.name}</td>
                    <td className="td text-slate-400">{fmtDate(al.createdAt)}</td>
                    <td className={`td ${overdue ? "font-bold text-danger" : "text-slate-400"}`}>
                      {fmtDate(al.expectedReturn)} {overdue && "⚠"}
                    </td>
                    <td className="td"><StatusPill status={al.asset.status} /></td>
                    {canAllocate && (
                      <td className="td">
                        <button className="btn-ghost text-xs" onClick={() => markReturned(al.id)}>Mark returned</button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={!!counterOfferModal} onClose={() => setCounterOfferModal(null)} title="Propose Counter-Offer">
        <div className="space-y-3">
          <p className="text-sm text-slate-400">
            Suggest an alternate expected return date for <strong>{counterOfferModal?.asset.name}</strong>.
            The requester will be notified.
          </p>
          <div>
            <label className="label">Suggested return date</label>
            <input className="input" type="date" value={counterDate} onChange={e => setCounterDate(e.target.value)} required />
          </div>
          <div>
            <label className="label">Notes (optional)</label>
            <textarea className="input min-h-20" value={counterNotes} onChange={e => setCounterNotes(e.target.value)} placeholder="e.g. Asset needed for project until this date…" />
          </div>
          <button className="btn-primary w-full justify-center" onClick={submitCounterOffer} disabled={!counterDate}>
            Send Counter-Offer
          </button>
        </div>
      </Modal>

      {toast && <Toast {...toast} />}
    </div>
  );
}
