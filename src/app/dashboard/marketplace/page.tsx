"use client";

import { useCallback, useEffect, useState } from "react";
import { Store, ArrowRight } from "lucide-react";
import { api, fmtDate, useUser } from "@/lib/client";
import { StatusPill, Modal, EmptyState, Spinner, Toast, useToast } from "@/components/ui";

type Asset = { id: string; tag: string; name: string; status: string; condition: string; location: string | null };
type Listing = {
  id: string; status: string; note: string | null; createdAt: string;
  fromDepartmentId: string | null; listedByUserId: string;
  asset: Asset; listedByName: string; fromDepartmentName: string | null; toDepartmentName: string | null; claimedByName: string | null;
};

export default function MarketplacePage() {
  const { user } = useUser();
  const { toast, show } = useToast();
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [tab, setTab] = useState<"OPEN" | "ALL">("OPEN");

  const load = useCallback(() => {
    api<{ listings: Listing[] }>(`/api/marketplace?status=${tab}`).then((r) => r.ok && setListings(r.data.listings));
    api<{ assets: Asset[] }>("/api/assets?status=AVAILABLE").then((r) => r.ok && setAssets(r.data.assets));
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  const canList = user && ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"].includes(user.role);

  async function claim(id: string) {
    const r = await api<{ error?: string }>(`/api/marketplace/${id}`, { method: "PATCH", body: JSON.stringify({ action: "claim" }) });
    if (r.ok) { show("Claimed — asset moved to your department"); load(); }
    else show(r.data.error ?? "Failed", "error");
  }

  async function cancel(id: string) {
    const r = await api<{ error?: string }>(`/api/marketplace/${id}`, { method: "PATCH", body: JSON.stringify({ action: "cancel" }) });
    if (r.ok) { show("Listing cancelled"); load(); }
    else show(r.data.error ?? "Failed", "error");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Cross-Department Marketplace</h1>
          <p className="text-sm text-slate-400">Idle assets offered by one department, claimable by any other.</p>
        </div>
        {canList && (
          <button className="btn-primary" onClick={() => setListOpen(true)}>
            <Store size={15} /> List an asset
          </button>
        )}
      </div>

      <div className="flex gap-2">
        <button className={tab === "OPEN" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("OPEN")}>Open listings</button>
        <button className={tab === "ALL" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("ALL")}>All history</button>
      </div>

      {!listings ? <Spinner /> : listings.length === 0 ? (
        <div className="card"><EmptyState text="No listings yet." /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {listings.map((l) => (
            <div key={l.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs text-primary">{l.asset.tag}</p>
                  <h3 className="font-semibold">{l.asset.name}</h3>
                </div>
                <StatusPill status={l.status === "OPEN" ? "AVAILABLE" : l.status === "CLAIMED" ? "ALLOCATED" : "LOST"} />
              </div>
              {l.note && <p className="mt-2 text-sm text-slate-300">{l.note}</p>}
              <p className="mt-2 text-xs text-slate-400">
                Offered from <span className="font-medium">{l.fromDepartmentName ?? "Unassigned"}</span> by {l.listedByName}
              </p>
              {l.status === "CLAIMED" && (
                <p className="text-xs text-slate-400">
                  Claimed by {l.claimedByName} <ArrowRight size={11} className="inline" /> {l.toDepartmentName}
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">{l.asset.condition} · {l.asset.location ?? "—"} · {fmtDate(l.createdAt)}</p>

              {l.status === "OPEN" && canList && (
                <div className="mt-3 flex gap-2">
                  {user?.departmentId && user.departmentId !== l.fromDepartmentId && (
                    <button className="btn-success text-xs" onClick={() => claim(l.id)}>Claim for my department</button>
                  )}
                  {(user?.id === l.listedByUserId || user?.role === "ADMIN") && (
                    <button className="btn-ghost text-xs" onClick={() => cancel(l.id)}>Cancel</button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {canList && (
        <ListModal open={listOpen} onClose={() => setListOpen(false)} assets={assets} onDone={() => { setListOpen(false); show("Asset listed on marketplace"); load(); }} />
      )}
      {toast && <Toast {...toast} />}
    </div>
  );
}

function ListModal({ open, onClose, assets, onDone }: { open: boolean; onClose: () => void; assets: Asset[]; onDone: () => void }) {
  const [assetId, setAssetId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<{ error?: string }>("/api/marketplace", { method: "POST", body: JSON.stringify({ assetId, note: note || undefined }) });
    setBusy(false);
    if (r.ok) { setAssetId(""); setNote(""); onDone(); }
    else setError(r.data.error ?? "Failed");
  }

  return (
    <Modal open={open} onClose={onClose} title="List an asset on the marketplace">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="label">Available asset from your department</label>
          <select className="input" value={assetId} onChange={(e) => setAssetId(e.target.value)} required>
            <option value="">Select asset…</option>
            {assets.map((a) => <option key={a.id} value={a.id}>{a.tag} — {a.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Note (optional)</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Idle since project wrap-up" />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>{busy ? "Listing…" : "List asset"}</button>
      </form>
    </Modal>
  );
}
