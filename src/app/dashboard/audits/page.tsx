"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, ClipboardCheck } from "lucide-react";
import { api, fmtDate, useUser } from "@/lib/client";
import { StatusPill, Modal, EmptyState, Spinner, Toast, useToast } from "@/components/ui";

type Asset = { id: string; tag: string; name: string; status: string };
type Item = {
  id: string; finding: string | null; notes: string | null;
  asset: { id: string; tag: string; name: string; status: string; discrepancyCount: number };
};
type Cycle = {
  id: string; name: string; scope: string; status: string;
  startDate: string; endDate: string; aiSummary: string | null; items: Item[];
};

export default function AuditsPage() {
  const { user } = useUser();
  const { toast, show } = useToast();
  const [cycles, setCycles] = useState<Cycle[] | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(() => {
    api<{ cycles: Cycle[] }>("/api/audits").then((r) => r.ok && setCycles(r.data.cycles));
    api<{ assets: Asset[] }>("/api/assets").then((r) => r.ok && setAssets(r.data.assets));
  }, []);
  useEffect(() => { load(); }, [load]);

  const canManage = user && ["ADMIN", "ASSET_MANAGER"].includes(user.role);

  async function mark(cycleId: string, itemId: string, finding: string) {
    const r = await api<{ error?: string }>(`/api/audits/${cycleId}/items/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify({ finding }),
    });
    if (r.ok) load();
    else show(r.data.error ?? "Failed", "error");
  }

  async function close(cycleId: string) {
    const r = await api<{ error?: string }>(`/api/audits/${cycleId}/close`, { method: "POST" });
    if (r.ok) { show("Cycle closed — statuses updated, summary generated"); load(); }
    else show(r.data.error ?? "Failed", "error");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Asset Audits</h1>
        <div className="flex items-center gap-3">
          <Link href="/dashboard/audits/my-assignments" className="btn-ghost">
            <ClipboardCheck size={15} /> My Assignments
          </Link>
          {canManage && (
            <button className="btn-primary" onClick={() => setCreateOpen(true)}>
              <ClipboardCheck size={15} /> New audit cycle
            </button>
          )}
        </div>
      </div>

      {!cycles ? <Spinner /> : cycles.length === 0 ? (
        <div className="card"><EmptyState text="No audit cycles yet." /></div>
      ) : (
        cycles.map((c) => {
          const done = c.items.filter((i) => i.finding).length;
          const counts = {
            VERIFIED: c.items.filter((i) => i.finding === "VERIFIED").length,
            MISSING: c.items.filter((i) => i.finding === "MISSING").length,
            DAMAGED: c.items.filter((i) => i.finding === "DAMAGED").length,
          };
          return (
            <div key={c.id} className="card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{c.name}</h2>
                  <p className="text-xs text-slate-400">
                    Scope: {c.scope} · {fmtDate(c.startDate)} → {fmtDate(c.endDate)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={c.status === "CLOSED" ? "RETIRED" : c.status === "OPEN" ? "AVAILABLE" : "RESERVED"} />
                  {c.status !== "CLOSED" && canManage && (
                    <button className="btn-primary text-xs" onClick={() => close(c.id)}>Close cycle</button>
                  )}
                </div>
              </div>

              {/* progress */}
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>{done}/{c.items.length} assets checked</span>
                  <span className="space-x-2">
                    <span className="text-success">✅ {counts.VERIFIED}</span>
                    <span className="text-danger">❌ {counts.MISSING}</span>
                    <span className="text-warning">⚠ {counts.DAMAGED}</span>
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded bg-white/5">
                  <div className="h-full bg-primary transition-all" style={{ width: `${c.items.length ? (done / c.items.length) * 100 : 0}%` }} />
                </div>
              </div>

              {c.aiSummary && (
                <div className="mt-3 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">
                  <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-primary">
                    <Sparkles size={12} /> AI discrepancy summary
                  </p>
                  <p className="text-slate-300">{c.aiSummary}</p>
                </div>
              )}

              <ul className="mt-3 divide-y divide-line">
                {c.items.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div>
                      <span className="font-mono text-xs text-primary">{i.asset.tag}</span>{" "}
                      <span className="font-medium">{i.asset.name}</span>
                      {i.asset.discrepancyCount >= 2 && (
                        <span className="ml-2 rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-bold text-danger">
                          RETIREMENT RECOMMENDED
                        </span>
                      )}
                    </div>
                    {c.status === "CLOSED" ? (
                      <span className={`text-xs font-bold ${
                        i.finding === "VERIFIED" ? "text-success" : i.finding === "MISSING" ? "text-danger" : i.finding === "DAMAGED" ? "text-warning" : "text-slate-500"
                      }`}>{i.finding ?? "UNCHECKED"}</span>
                    ) : (
                      <div className="flex gap-1">
                        {(["VERIFIED", "MISSING", "DAMAGED"] as const).map((f) => (
                          <button
                            key={f}
                            onClick={() => mark(c.id, i.id, f)}
                            className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                              i.finding === f
                                ? f === "VERIFIED" ? "bg-success/25 text-success" : f === "MISSING" ? "bg-danger/25 text-danger" : "bg-warning/25 text-warning"
                                : "bg-white/5 text-slate-400 hover:bg-white/10"
                            }`}
                          >
                            {f === "VERIFIED" ? "✅" : f === "MISSING" ? "❌" : "⚠"} {f}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })
      )}

      {canManage && (
        <CreateCycleModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          assets={assets}
          onCreated={() => { setCreateOpen(false); show("Audit cycle created"); load(); }}
        />
      )}
      {toast && <Toast {...toast} />}
    </div>
  );
}

function CreateCycleModal({
  open, onClose, assets, onCreated,
}: {
  open: boolean; onClose: () => void; assets: Asset[]; onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [scope, setScope] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (selected.size === 0) { setError("Select at least one asset"); return; }
    setBusy(true);
    setError("");
    const r = await api<{ error?: string }>("/api/audits", {
      method: "POST",
      body: JSON.stringify({ name, scope, startDate, endDate, assetIds: Array.from(selected), auditorIds: [] }),
    });
    setBusy(false);
    if (r.ok) {
      setName(""); setScope(""); setSelected(new Set());
      onCreated();
    } else setError(r.data.error ?? "Failed");
  }

  return (
    <Modal open={open} onClose={onClose} title="Create audit cycle" wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Q3 Engineering Audit" required /></div>
          <div><label className="label">Scope</label>
            <input className="input" value={scope} onChange={(e) => setScope(e.target.value)} placeholder="Engineering / 2nd floor" required /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Start date</label>
            <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required /></div>
          <div><label className="label">End date</label>
            <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required /></div>
        </div>
        <div>
          <label className="label">Assets in scope ({selected.size} selected)</label>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-line bg-bg p-2">
            {assets.map((a) => (
              <label key={a.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-white/5">
                <input type="checkbox" checked={selected.has(a.id)} onChange={() => toggle(a.id)} />
                <span className="font-mono text-xs text-primary">{a.tag}</span> {a.name}
                <span className="ml-auto"><StatusPill status={a.status} /></span>
              </label>
            ))}
          </div>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>{busy ? "Creating…" : "Create cycle"}</button>
      </form>
    </Modal>
  );
}
