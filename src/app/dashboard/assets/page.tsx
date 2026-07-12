"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, Package, User, Wrench, Check, AlertTriangle, X, QrCode, Camera, Upload, Link2, ShieldCheck } from "lucide-react";
import { api, fmtDate, useUser } from "@/lib/client";
import { calculateHealthScore, getHealthLabel, getHealthColorClass } from "@/utils/healthScore";
import { StatusPill, Modal, Spinner, EmptyState, useToast, Toast } from "@/components/ui";
import { ASSET_STATUSES } from "@/lib/constants";
import { QRScanner } from "@/components/QRScanner";

type Asset = {
  id: string; tag: string; name: string; status: string; condition: string;
  location: string | null; serialNumber: string | null; isBookable: boolean;
  category: { id: string; name: string }; department: { id: string; name: string } | null;
  currentHolder: { id: string; name: string } | null; expectedReturn: string | null;
  acquisitionCost: number | null; repairCount: number; latestSeverity: number;
  createdAt: string;
};
type Category = { id: string; name: string };
type Department = { id: string; name: string };
type TwinEvent = { date: string; type: string; label: string; icon: string };
type Twin = {
  asset: Asset & { acquisitionDate: string | null; createdAt: string };
  timeline: TwinEvent[];
  alerts: string[];
  currentHolder: { id: string; name: string; since: string; expectedReturn: string | null } | null;
};
type DamageAssessment = {
  id: string;
  severityScore: number;
  damageType: string;
  detailedFindings: string;
  repairCostBracket: string;
  recommendedAction: string;
  confidence: number;
  createdAt: string;
};

const ICONS: Record<string, typeof Package> = {
  package: Package, user: User, wrench: Wrench, check: Check, alert: AlertTriangle, camera: Camera,
};

// ─── Image Compression Utility ──────────────────────────────────────────
async function compressImage(file: File): Promise<{ base64: string; mime: string }> {
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    const img = new Image();
    img.onload = () => {
      const MAX = 800;
      let { width, height } = img;
      if (width > height && width > MAX) { height = (height * MAX) / width; width = MAX; }
      else if (height > MAX) { width = (width * MAX) / height; height = MAX; }
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = reader.result as string;
            resolve({ base64: dataUrl.split(",")[1], mime: "image/jpeg" });
          };
          reader.readAsDataURL(blob!);
        },
        "image/jpeg",
        0.75
      );
    };
    img.src = URL.createObjectURL(file);
  });
}

// ─── Severity color helper ──────────────────────────────────────────────
function severityColor(score: number): string {
  if (score <= 3) return "#10B981"; // green
  if (score <= 6) return "#F59E0B"; // yellow
  return "#EF4444"; // red
}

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
  const [aiFilters, setAiFilters] = useState<string[]>([]);
  const [aiSearching, setAiSearching] = useState(false);
  const [twin, setTwin] = useState<Twin | null>(null);
  const [twinLoading, setTwinLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Damage assessment state
  const [assessOpen, setAssessOpen] = useState(false);
  const [assessLoading, setAssessLoading] = useState(false);
  const [assessResult, setAssessResult] = useState<{
    severity_score: number; damage_type: string; detailed_findings: string;
    repair_cost_bracket: string; recommended_action: string; confidence: number;
    technician_notes: string; deprecation_risk: boolean;
  } | null>(null);
  const [assessHistory, setAssessHistory] = useState<DamageAssessment[]>([]);
  const [ledgerInfo, setLedgerInfo] = useState<{ count: number; valid: boolean } | null>(null);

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

  // Debounced AI search
  function onQueryChange(value: string) {
    setQ(value);
    setAiInfo("");
    setAiFilters([]);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (value.trim().length >= 3) {
      debounceRef.current = setTimeout(() => aiSearch(value), 600);
    }
  }

  async function aiSearch(query?: string) {
    const searchQuery = query || q;
    if (!searchQuery.trim()) return;
    setAiSearching(true);
    setAiInfo("Thinking…");
    try {
      type AiFilters = {
        statuses?: string[]; categories?: string[]; departments?: string[];
        keyword?: string; holderName?: string; minCost?: number; maxCost?: number;
        condition?: string; bookableOnly?: boolean; insight?: string;
      };
      const r = await api<{ assets: Asset[]; filters: AiFilters; source: string }>("/api/ai/search", {
        method: "POST",
        body: JSON.stringify({ query: searchQuery }),
      });
      if (r.ok) {
        setAssets(r.data.assets);
        
        // Map rich filters to badges
        const badges: string[] = [];
        const f = r.data.filters;
        if (f.statuses?.length) badges.push(`Status: ${f.statuses.join(", ")}`);
        if (f.categories?.length) badges.push(`Category: ${f.categories.join(", ")}`);
        if (f.departments?.length) badges.push(`Dept: ${f.departments.join(", ")}`);
        if (f.keyword) badges.push(`Keyword: ${f.keyword}`);
        if (f.holderName) badges.push(`Holder: ${f.holderName}`);
        if (f.minCost || f.maxCost) {
            const min = f.minCost ? `$${f.minCost}` : "$0";
            const max = f.maxCost ? `$${f.maxCost}` : "+";
            badges.push(`Cost: ${min} - ${max}`);
        }
        if (f.condition) badges.push(`Condition: ${f.condition}`);
        if (f.bookableOnly) badges.push("Bookable items only");

        setAiFilters(badges);
        setAiInfo(f.insight ? f.insight : `Parsed successfully (${r.data.source})`);
      } else {
        setAiInfo("");
      }
    } catch {
      setAiInfo("");
    }
    setAiSearching(false);
  }

  async function openTwin(id: string) {
    setTwinLoading(true);
    setTwin(null);
    setAssessResult(null);
    setAssessHistory([]);
    setLedgerInfo(null);
    const r = await api<Twin>(`/api/assets/${id}`);
    if (r.ok) {
      setTwin(r.data);
      // Load assessment history
      api<{ assessments: DamageAssessment[] }>(`/api/ai/damage-assess?assetId=${id}`).then((h) => {
        if (h.ok) setAssessHistory(h.data.assessments);
      });
      // Load Trust Ledger entries for this asset
      api<{ entries: unknown[]; verify: { valid: boolean } }>(`/api/ledger?assetId=${id}`).then((l) => {
        if (l.ok) setLedgerInfo({ count: l.data.entries.length, valid: l.data.verify.valid });
      });
    }
    setTwinLoading(false);
  }

  async function handleDamageAssess(file: File) {
    if (!twin) return;
    setAssessLoading(true);
    setAssessResult(null);
    try {
      const { base64, mime } = await compressImage(file);
      const r = await api<{
        assessment: {
          severity_score: number; damage_type: string; detailed_findings: string;
          repair_cost_bracket: string; recommended_action: string; confidence: number;
          technician_notes: string; deprecation_risk: boolean;
        };
        source: string;
      }>("/api/ai/damage-assess", {
        method: "POST",
        body: JSON.stringify({
          assetId: twin.asset.id,
          imageBase64: base64,
          mimeType: mime,
        }),
      });
      if (r.ok) {
        setAssessResult(r.data.assessment);
        show(r.data.source === "ai" ? "AI assessment complete ✨" : "Assessment complete");
        // Refresh history
        api<{ assessments: DamageAssessment[] }>(`/api/ai/damage-assess?assetId=${twin.asset.id}`).then((h) => {
          if (h.ok) setAssessHistory(h.data.assessments);
        });
      } else {
        show("Analysis unavailable. Please log notes manually.", "error");
      }
    } catch {
      show("Analysis unavailable. Please log notes manually.", "error");
    }
    setAssessLoading(false);
    setAssessOpen(false);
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
            <div className="relative flex-1">
              <input
                className="input"
                placeholder='Search — or try AI: "laptops that need repair"'
                value={q}
                onChange={(e) => onQueryChange(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && aiSearch()}
              />
              {aiSearching && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-primary" />
                </div>
              )}
            </div>
            <button className="btn-ghost whitespace-nowrap" onClick={() => aiSearch()}>
              <Sparkles size={15} className="text-primary" /> AI Search
            </button>
            <button className="btn-ghost whitespace-nowrap" onClick={() => setShowScanner(true)}>
              <QrCode size={15} className="text-primary" /> Scan QR
            </button>
          </div>
          {(aiInfo || aiFilters.length > 0) && (
            <div className="mb-6 flex flex-col items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center">
              <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-primary">
                <Sparkles size={14} /> AI Analysis:
              </div>
              <div className="text-sm text-slate-300">{aiInfo}</div>
              {aiFilters.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2 sm:mt-0 sm:ml-auto">
                  {aiFilters.map((f) => (
                    <span key={f} className="rounded-full bg-primary/20 px-2.5 py-1 text-xs font-medium text-primary shadow-sm border border-primary/20">
                      {f}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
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
                  <th className="th">Tag</th><th className="th">Name</th><th className="th">Health</th><th className="th">Status</th>
                  <th className="th">Category</th><th className="th">Holder</th><th className="th">Location</th>
                </tr>
              </thead>
              <tbody>
                {assets.map((a) => {
                  const { score } = calculateHealthScore(a, a.repairCount, a.latestSeverity);
                  return (
                  <tr key={a.id} className="cursor-pointer hover:bg-white/5" onClick={() => openTwin(a.id)}>
                    <td className="td font-mono text-xs text-primary">{a.tag}</td>
                    <td className="td font-medium">{a.name}</td>
                    <td className="td">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${getHealthColorClass(score)}`}>
                        {score} - {getHealthLabel(score)}
                      </span>
                    </td>
                    <td className="td"><StatusPill status={a.status} /></td>
                    <td className="td text-slate-400">{a.category.name}</td>
                    <td className="td text-slate-400">{a.currentHolder?.name ?? "—"}</td>
                    <td className="td text-slate-400">{a.location ?? "—"}</td>
                  </tr>
                )})}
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
                    {(() => {
                      const { score, agePenalty, repairPenalty, damagePenalty } = calculateHealthScore(twin.asset, twin.asset.repairCount, twin.asset.latestSeverity);
                      return (
                        <div className="mt-2">
                           <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold border ${getHealthColorClass(score)}`}>
                             Health: {score} ({getHealthLabel(score)})
                           </span>
                           <p className="mt-1 text-[10px] text-slate-500">
                             Age penalty: -{agePenalty} | Repairs: -{repairPenalty} | Damage: -{damagePenalty}
                           </p>
                        </div>
                      );
                    })()}
                  </div>
                  <button onClick={() => setTwin(null)} className="text-slate-500 hover:text-white"><X size={16} /></button>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={twin.asset.status} />
                  {ledgerInfo && ledgerInfo.count > 0 && (
                    <a
                      href="/dashboard/ledger"
                      className={`flex items-center gap-1 rounded px-2 py-0.5 text-xs font-semibold ${
                        ledgerInfo.valid ? "bg-success/15 text-success" : "bg-danger/15 text-danger"
                      }`}
                      title="View Trust Ledger"
                    >
                      {ledgerInfo.valid ? <ShieldCheck size={12} /> : <Link2 size={12} />}
                      {ledgerInfo.count} chained event{ledgerInfo.count === 1 ? "" : "s"} · {ledgerInfo.valid ? "Verified" : "Broken"}
                    </a>
                  )}
                </div>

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

                {/* AI DAMAGE ASSESSMENT SECTION */}
                <div className="mt-4">
                  <p className="label">AI condition assessment</p>
                  <div className="mt-1 flex gap-2">
                    <button
                      className="btn-ghost text-xs"
                      onClick={() => setAssessOpen(true)}
                      disabled={assessLoading}
                    >
                      <Camera size={14} />
                      {assessLoading ? "Analyzing…" : "Assess Condition"}
                    </button>
                  </div>

                  {assessLoading && (
                    <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
                      <div className="h-3 w-3 animate-spin rounded-full border border-line border-t-primary" />
                      Analyzing condition with AI…
                    </div>
                  )}

                  {assessResult && (
                    <div className="mt-2 rounded-lg border border-line bg-bg p-3 text-xs fade-up">
                      <div className="flex items-center justify-between mb-2">
                        <span className="flex items-center gap-1 font-semibold text-primary">
                          <Sparkles size={12} /> AI Assessment
                        </span>
                        <span
                          className="rounded px-2 py-0.5 font-bold text-xs"
                          style={{
                            backgroundColor: `${severityColor(assessResult.severity_score)}22`,
                            color: severityColor(assessResult.severity_score),
                            border: `1px solid ${severityColor(assessResult.severity_score)}44`,
                          }}
                        >
                          {assessResult.severity_score}/10
                        </span>
                      </div>
                      <div className="space-y-1.5 text-slate-300">
                        <p><b>Type:</b> {assessResult.damage_type}</p>
                        <p><b>Findings:</b> {assessResult.detailed_findings}</p>
                        <p><b>Cost estimate:</b> {assessResult.repair_cost_bracket}</p>
                        <p><b>Action:</b> {assessResult.recommended_action}</p>
                        {assessResult.technician_notes && <p><b>Notes:</b> {assessResult.technician_notes}</p>}
                        {assessResult.deprecation_risk && (
                          <p className="text-warning font-medium">⚠ Deprecation risk flagged</p>
                        )}
                        <p className="text-slate-500">Confidence: {Math.round(assessResult.confidence * 100)}%</p>
                      </div>
                    </div>
                  )}

                  {assessHistory.length > 0 && (
                    <div className="mt-3">
                      <p className="label">Assessment history</p>
                      <div className="mt-1 space-y-1.5">
                        {assessHistory.slice(0, 5).map((a) => (
                          <div key={a.id} className="flex items-center justify-between rounded border border-line px-2 py-1.5 text-xs">
                            <div className="flex items-center gap-2">
                              <span
                                className="rounded px-1.5 py-0.5 font-bold"
                                style={{
                                  backgroundColor: `${severityColor(a.severityScore)}22`,
                                  color: severityColor(a.severityScore),
                                }}
                              >
                                {a.severityScore}/10
                              </span>
                              <span className="text-slate-400">{a.damageType}</span>
                            </div>
                            <span className="text-slate-500">{fmtDate(a.createdAt)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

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

      {/* DAMAGE PHOTO UPLOAD MODAL */}
      <Modal open={assessOpen} onClose={() => setAssessOpen(false)} title="Assess Asset Condition">
        <div className="space-y-3">
          <p className="text-sm text-slate-400">
            Upload a photo of the asset. AI will analyze its condition and provide a detailed assessment.
          </p>
          <div className="rounded-lg border border-primary/30 bg-primary/10 p-2 text-xs text-slate-300">
            <Sparkles size={12} className="mr-1 inline text-primary" />
            Gemini AI analyzes physical damage, screen issues, corrosion, liquid damage, and cosmetic wear.
          </div>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-line p-6 hover:border-primary/50 transition-colors">
            <Upload size={24} className="text-slate-400" />
            <span className="text-sm text-slate-400">Click to upload photo</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleDamageAssess(file);
              }}
            />
          </label>
        </div>
      </Modal>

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
