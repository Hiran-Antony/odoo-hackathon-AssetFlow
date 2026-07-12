"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, Wrench, AlertTriangle, Clock } from "lucide-react";
import { api, fmtDate, useUser } from "@/lib/client";
import { Modal, EmptyState, Spinner, Toast, useToast } from "@/components/ui";

type Asset = { id: string; tag: string; name: string; status: string };
type Request = {
  id: string; issue: string; priority: string; status: string; createdAt: string;
  photoUrl: string | null; aiSeverity: string | null; aiCategory: string | null; aiSummary: string | null;
  technicianId: string | null;
  escalationLabel: string; msUntilNextEscalation: number | null;
  asset: { id: string; tag: string; name: string; status: string };
  user: { id: string; name: string };
};

function fmtMinutes(ms: number | null) {
  if (ms == null) return null;
  const mins = Math.ceil(ms / 60000);
  return mins <= 0 ? "any moment" : `${mins}m`;
}

const PRIORITY_COLOR: Record<string, string> = {
  CRITICAL: "#EF4444", HIGH: "#F97316", MEDIUM: "#F59E0B", LOW: "#10B981",
};
const PIPELINE = ["PENDING", "APPROVED", "IN_PROGRESS", "RESOLVED"];

export default function MaintenancePage() {
  const { user } = useUser();
  const { toast, show } = useToast();
  const [requests, setRequests] = useState<Request[] | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [employees, setEmployees] = useState<Array<{id: string; name: string; email: string}>>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<string | null>(null);
  const [selectedTech, setSelectedTech] = useState("");

  const load = useCallback(() => {
    api<{ requests: Request[] }>("/api/maintenance").then((r) => r.ok && setRequests(r.data.requests));
    api<{ assets: Asset[] }>("/api/assets").then((r) => r.ok && setAssets(r.data.assets));
    api<{ employees: { id: string; name: string; email: string }[] }>("/api/org/employees").then((r) => r.ok && setEmployees(r.data.employees));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(load, 30000); // keeps escalation countdowns live
    return () => clearInterval(id);
  }, [load]);

  const canManage = user && ["ADMIN", "ASSET_MANAGER"].includes(user.role);

  async function act(id: string, action: string, technicianId?: string) {
    const body: Record<string, string> = { action };
    if (technicianId) body.technicianId = technicianId;
    const r = await api<{ error?: string }>(`/api/maintenance/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    if (r.ok) { show(`${action.charAt(0).toUpperCase() + action.slice(1)}d successfully`); load(); }
    else show(r.data.error ?? "Failed", "error");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Maintenance</h1>
        <button className="btn-primary" onClick={() => setCreateOpen(true)}>
          <Wrench size={15} /> Raise request
        </button>
      </div>

      {!requests ? <Spinner /> : requests.length === 0 ? (
        <div className="card"><EmptyState text="No maintenance requests." /></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {requests.map((m) => {
            const pc = PRIORITY_COLOR[m.priority] ?? "#64748B";
            const stepIdx = PIPELINE.indexOf(m.status);
            return (
              <div key={m.id} className="card" style={{ borderLeft: `3px solid ${pc}` }}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs text-primary">{m.asset.tag}</p>
                    <h3 className="font-semibold">{m.asset.name}</h3>
                  </div>
                  <span className="rounded px-2 py-0.5 text-xs font-bold" style={{ backgroundColor: `${pc}22`, color: pc }}>
                    {m.priority}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-300">{m.issue}</p>

                {m.aiSeverity && (
                  <div className="mt-2 rounded-lg border border-primary/30 bg-primary/10 p-2 text-xs">
                    <p className="flex items-center gap-1 font-semibold text-primary">
                      <Sparkles size={12} /> AI-assessed
                    </p>
                    <p className="mt-1 text-slate-300">
                      Severity: <b>{m.aiSeverity}</b> · Category: <b>{m.aiCategory}</b>
                    </p>
                    {m.aiSummary && <p className="text-slate-400">{m.aiSummary}</p>}
                  </div>
                )}

                {m.photoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.photoUrl} alt="damage" className="mt-2 max-h-40 rounded-lg border border-line object-cover" />
                )}

                {/* status pipeline stepper */}
                <div className="mt-3 flex items-center gap-1">
                  {m.status === "REJECTED" ? (
                    <span className="text-xs font-bold text-danger">REJECTED</span>
                  ) : (
                    PIPELINE.map((s, i) => (
                      <div key={s} className="flex items-center gap-1">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            i <= stepIdx ? "bg-primary/20 text-primary" : "bg-white/5 text-slate-500"
                          }`}
                        >
                          {s.replace("_", " ")}
                        </span>
                        {i < PIPELINE.length - 1 && <span className="text-slate-600">→</span>}
                      </div>
                    ))
                  )}
                </div>

                <p className="mt-2 text-xs text-slate-500">
                  Raised by {m.user.name} · {fmtDate(m.createdAt)}
                  {m.technicianId && (
                    <span className="ml-2 text-primary">
                      🔧 {employees.find(e => e.id === m.technicianId)?.name ?? "Technician assigned"}
                    </span>
                  )}
                </p>
                {m.escalationLabel && (
                  <p className="mt-1 flex items-center gap-1 text-xs font-bold text-danger">
                    <AlertTriangle size={12} /> {m.escalationLabel}
                  </p>
                )}
                {m.status === "PENDING" && m.msUntilNextEscalation != null && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <Clock size={11} /> Escalates in {fmtMinutes(m.msUntilNextEscalation)} if untouched
                  </p>
                )}

                {canManage && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.status === "PENDING" && (
                      <>
                        <button className="btn-success text-xs" onClick={() => act(m.id, "approve")}>Approve → Under Maintenance</button>
                        <button className="btn-danger text-xs" onClick={() => act(m.id, "reject")}>Reject</button>
                      </>
                    )}
                    {m.status === "APPROVED" && (
                      <>
                        <button className="btn-ghost text-xs" onClick={() => { setAssignTarget(m.id); setSelectedTech(m.technicianId ?? ""); }}>Assign technician</button>
                        <button className="btn-ghost text-xs" onClick={() => act(m.id, "start")}>Start work</button>
                      </>
                    )}
                    {["APPROVED", "IN_PROGRESS"].includes(m.status) && (
                      <button className="btn-success text-xs" onClick={() => act(m.id, "resolve")}>Resolve → Available</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Technician assignment modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setAssignTarget(null)}>
          <div className="card fade-up w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold">Assign Technician</h3>
              <button onClick={() => setAssignTarget(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="label">Select technician</label>
                <select className="input" value={selectedTech} onChange={e => setSelectedTech(e.target.value)}>
                  <option value="">Unassigned</option>
                  {employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.email})</option>)}
                </select>
              </div>
              <button
                className="btn-primary w-full justify-center"
                onClick={async () => {
                  await act(assignTarget, "assign", selectedTech || undefined);
                  setAssignTarget(null);
                }}
              >
                Save assignment
              </button>
            </div>
          </div>
        </div>
      )}

      <CreateRequestModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        assets={assets}
        onCreated={(src) => {
          setCreateOpen(false);
          show(src === "ai" ? "Request raised — AI triage applied ✨" : "Request raised — triaged");
          load();
        }}
      />
      {toast && <Toast {...toast} />}
    </div>
  );
}

function CreateRequestModal({
  open, onClose, assets, onCreated,
}: {
  open: boolean; onClose: () => void; assets: Asset[]; onCreated: (source: string) => void;
}) {
  const [assetId, setAssetId] = useState("");
  const [issue, setIssue] = useState("");
  const [photo, setPhoto] = useState<{ base64: string; mime: string; preview: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setPhoto({ base64: dataUrl, mime: f.type, preview: dataUrl });
    };
    reader.readAsDataURL(f);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<{ error?: string; triageSource?: string }>("/api/maintenance", {
      method: "POST",
      body: JSON.stringify({
        assetId,
        issue,
        photoBase64: photo?.base64,
        photoMimeType: photo?.mime,
      }),
    });
    setBusy(false);
    if (r.ok) {
      setAssetId(""); setIssue(""); setPhoto(null);
      onCreated(r.data.triageSource ?? "heuristic");
    } else setError(r.data.error ?? "Failed");
  }

  return (
    <Modal open={open} onClose={onClose} title="Raise maintenance request">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="label">Asset</label>
          <select className="input" value={assetId} onChange={(e) => setAssetId(e.target.value)} required>
            <option value="">Select asset…</option>
            {assets.map((a) => <option key={a.id} value={a.id}>{a.tag} — {a.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Describe the issue</label>
          <textarea className="input min-h-24" value={issue} onChange={(e) => setIssue(e.target.value)} minLength={5} required
            placeholder="e.g. Screen cracked on the left corner after a fall" />
        </div>
        <div>
          <label className="label">Damage photo (optional — AI reads it)</label>
          <input ref={fileRef} type="file" accept="image/*" onChange={onFile} className="text-xs text-slate-400" />
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.preview} alt="preview" className="mt-2 max-h-36 rounded-lg border border-line" />
          )}
        </div>
        <div className="rounded-lg border border-primary/30 bg-primary/10 p-2 text-xs text-slate-300">
          <Sparkles size={12} className="mr-1 inline text-primary" />
          Severity, category and summary are auto-assessed on submit. The Asset Manager can override.
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>
          {busy ? "Submitting — AI triaging…" : "Submit request"}
        </button>
      </form>
    </Modal>
  );
}
