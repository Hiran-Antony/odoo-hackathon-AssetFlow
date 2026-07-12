"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles, Package, User, Wrench, Check, AlertTriangle, X, QrCode } from "lucide-react";
import { api, fmtDate, useUser } from "@/lib/client";
import { StatusPill, Modal, Spinner, EmptyState, useToast, Toast } from "@/components/ui";
import { ASSET_STATUSES } from "@/lib/constants";
import { QRScanner } from "@/components/QRScanner";

type Asset = {
  id: string; tag: string; name: string; status: string; condition: string;
  location: string | null; serialNumber: string | null; isBookable: boolean;
  category: { id: string; name: string }; department: { id: string; name: string } | null;
  currentHolder: { id: string; name: string } | null; expectedReturn: string | null;
  acquisitionCost: number | null;
};
type Category = { id: string; name: string };
type Department = { id: string; name: string };
type TwinEvent = { date: string; type: string; label: string; icon: string };
type Twin = {
  asset: Asset & { acquisitionDate: string | null };
  timeline: TwinEvent[];
  alerts: string[];
  currentHolder: { id: string; name: string; since: string; expectedReturn: string | null } | null;
};

const ICONS: Record<string, typeof Package> = {
  package: Package, user: User, wrench: Wrench, check: Check, alert: AlertTriangle,
};

export default function AssetsPage() {
  const { user } = useUser();
  const { toast, show } = useToast();
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [aiInfo, setAiInfo] = useState("");
  const [twin, setTwin] = useState<Twin | null>(null);
  const [twinLoading, setTwinLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (categoryId) params.set("categoryId", categoryId);
    api<{ assets: Asset[] }>(`/api/assets?${params}`).then((r) => r.ok && setAssets(r.data.assets));
  }, [q, status, categoryId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api<{ categories: Category[] }>("/api/org/categories").then((r) => r.ok && setCategories(r.data.categories));
    api<{ departments: Department[] }>("/api/org/departments").then((r) => r.ok && setDepartments(r.data.departments));
  }, []);

  async function aiSearch() {
    if (!q.trim()) return;
    setAiInfo("Thinking…");
    const r = await api<{ assets: Asset[]; filters: Record<string, string>; source: string }>("/api/ai/search", {
      method: "POST",
      body: JSON.stringify({ query: q }),
    });
    if (r.ok) {
      setAssets(r.data.assets);
      const f = Object.entries(r.data.filters).filter(([k, v]) => v && k !== "source").map(([k, v]) => `${k}: ${v}`).join(" · ");
      setAiInfo(`✨ Interpreted as → ${f || "free text"}`);
    } else setAiInfo("");
  }

  async function openTwin(id: string) {
    setTwinLoading(true);
    setTwin(null);
    const r = await api<Twin>(`/api/assets/${id}`);
    if (r.ok) setTwin(r.data);
    setTwinLoading(false);
  }

  const canManage = user && ["ADMIN", "ASSET_MANAGER"].includes(user.role);

  return (
    <div className="flex gap-6">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Asset Registry</h1>
          {canManage && <button className="btn-primary" onClick={() => setCreateOpen(true)}>+ Register asset</button>}
        </div>

        <div className="card space-y-3">
          <div className="flex gap-2">
            <input
              className="input"
              placeholder='Search — or try AI: "laptops that need repair"'
              value={q}
              onChange={(e) => { setQ(e.target.value); setAiInfo(""); }}
              onKeyDown={(e) => e.key === "Enter" && aiSearch()}
            />
            <button className="btn-ghost whitespace-nowrap" onClick={aiSearch}>
              <Sparkles size={15} className="text-primary" /> AI Search
            </button>
            <button className="btn-ghost whitespace-nowrap" onClick={() => setShowScanner(true)}>
              <QrCode size={15} className="text-primary" /> Scan QR
            </button>
          </div>
          {aiInfo && <p className="text-xs text-primary">{aiInfo}</p>}
          <div className="flex flex-wrap gap-2">
            <select className="input max-w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {ASSET_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
            </select>
            <select className="input max-w-48" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        <div className="card overflow-x-auto p-0">
          {!assets ? <Spinner /> : assets.length === 0 ? <EmptyState text="No assets match." /> : (
            <table className="w-full">
              <thead>
                <tr>
                  <th className="th">Tag</th><th className="th">Name</th><th className="th">Status</th>
                  <th className="th">Category</th><th className="th">Holder</th><th className="th">Location</th>
                </tr>
              </thead>
              <tbody>
                {assets.map((a) => (
                  <tr key={a.id} className="cursor-pointer hover:bg-white/5" onClick={() => openTwin(a.id)}>
                    <td className="td font-mono text-xs text-primary">{a.tag}</td>
                    <td className="td font-medium">{a.name}</td>
                    <td className="td"><StatusPill status={a.status} /></td>
                    <td className="td text-slate-400">{a.category.name}</td>
                    <td className="td text-slate-400">{a.currentHolder?.name ?? "—"}</td>
                    <td className="td text-slate-400">{a.location ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* DIGITAL TWIN SIDEBAR */}
      {(twin || twinLoading) && (
        <aside className="slide-in w-96 shrink-0">
          <div className="card sticky top-20 max-h-[85vh] overflow-y-auto">
            {twinLoading || !twin ? <Spinner /> : (
              <>
                <div className="mb-3 flex items-start justify-between">
                  <div>
                    <p className="font-mono text-xs text-primary">{twin.asset.tag}</p>
                    <h3 className="text-lg font-bold">{twin.asset.name}</h3>
                  </div>
                  <button onClick={() => setTwin(null)} className="text-slate-500 hover:text-white"><X size={16} /></button>
                </div>
                <StatusPill status={twin.asset.status} />

                {twin.alerts.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <p className="label">Predictive alerts</p>
                    {twin.alerts.map((a, i) => (
                      <div key={i} className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 p-2 text-xs text-warning">
                        <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {a}
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4">
                  <p className="label">Lifecycle timeline</p>
                  <ul className="mt-2 space-y-0">
                    {twin.timeline.map((e, i) => {
                      const Icon = ICONS[e.icon] ?? Package;
                      return (
                        <li key={i} className="relative flex gap-3 pb-4 pl-1 last:pb-0">
                          {i < twin.timeline.length - 1 && <span className="absolute left-[11px] top-6 h-full w-px bg-line" />}
                          <span className="z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-bg">
                            <Icon size={12} className={e.icon === "alert" ? "text-danger" : e.icon === "check" ? "text-success" : "text-primary"} />
                          </span>
                          <div className="text-xs">
                            <p className="text-slate-200">{e.label}</p>
                            <p className="text-slate-500">{fmtDate(e.date)}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="mt-4 rounded-lg border border-line bg-bg p-3 text-xs">
                  <p className="label">Custody info</p>
                  <p>Held by: <span className="font-medium">{twin.currentHolder?.name ?? "Nobody"}</span></p>
                  {twin.currentHolder?.expectedReturn && <p>Expected return: {fmtDate(twin.currentHolder.expectedReturn)}</p>}
                  <p>Location: {twin.asset.location ?? "—"}</p>
                  <p>Condition: {twin.asset.condition}</p>
                  {twin.asset.acquisitionCost != null && <p>Value: ₹{twin.asset.acquisitionCost.toLocaleString()}</p>}
                </div>
              </>
            )}
          </div>
        </aside>
      )}

      {canManage && (
        <CreateAssetModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          categories={categories}
          departments={departments}
          onCreated={() => { setCreateOpen(false); load(); show("Asset registered"); }}
        />
      )}
      {toast && <Toast {...toast} />}
      <QRScanner 
        isOpen={showScanner} 
        onClose={() => setShowScanner(false)} 
        onScan={(scannedText) => {
          setQ(scannedText);
          setShowScanner(false);
        }} 
      />
    </div>
  );
}

function CreateAssetModal({
  open, onClose, categories, departments, onCreated,
}: {
  open: boolean; onClose: () => void; categories: Category[]; departments: Department[]; onCreated: () => void;
}) {
  const [form, setForm] = useState({
    name: "", categoryId: "", serialNumber: "", location: "", departmentId: "",
    isBookable: false, acquisitionCost: "", acquisitionDate: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<{ error?: string }>("/api/assets", {
      method: "POST",
      body: JSON.stringify({
        name: form.name,
        categoryId: form.categoryId,
        serialNumber: form.serialNumber || undefined,
        location: form.location || undefined,
        departmentId: form.departmentId || null,
        isBookable: form.isBookable,
        acquisitionCost: form.acquisitionCost ? Number(form.acquisitionCost) : undefined,
        acquisitionDate: form.acquisitionDate || undefined,
      }),
    });
    setBusy(false);
    if (r.ok) onCreated();
    else setError(r.data.error ?? "Failed");
  }

  return (
    <Modal open={open} onClose={onClose} title="Register asset">
      <form onSubmit={submit} className="space-y-3">
        <div><label className="label">Name</label>
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
        <div><label className="label">Category</label>
          <select className="input" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} required>
            <option value="">Select…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Serial no.</label>
            <input className="input" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></div>
          <div><label className="label">Location</label>
            <input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Department</label>
            <select className="input" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
              <option value="">None</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select></div>
          <div><label className="label">Cost (₹)</label>
            <input className="input" type="number" value={form.acquisitionCost} onChange={(e) => setForm({ ...form, acquisitionCost: e.target.value })} /></div>
        </div>
        <div><label className="label">Acquisition date</label>
          <input className="input" type="date" value={form.acquisitionDate} onChange={(e) => setForm({ ...form, acquisitionDate: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={form.isBookable} onChange={(e) => setForm({ ...form, isBookable: e.target.checked })} />
          Bookable resource (room, vehicle, shared equipment)
        </label>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>{busy ? "Registering…" : "Register"}</button>
      </form>
    </Modal>
  );
}
