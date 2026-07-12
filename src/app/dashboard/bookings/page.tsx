"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, XCircle, Layers } from "lucide-react";
import { api, fmtDateTime, useUser } from "@/lib/client";
import { StatusPill, EmptyState, Toast, useToast } from "@/components/ui";
import { BookingCalendar } from "@/components/BookingCalendar";

type Asset = { id: string; tag: string; name: string; location: string | null };
type Booking = {
  id: string; startTime: string; endTime: string; status: string;
  asset: { id: string; tag: string; name: string }; user: { id: string; name: string };
};
type ConflictInfo = {
  conflicts: { bookedBy: string; startTime: string; endTime: string }[];
  nextAvailable: { start: string; end: string };
};
type BundleConflictItem = { assetTag?: string; assetName?: string; error?: string; conflicts?: { bookedBy: string; startTime: string; endTime: string }[]; nextAvailable?: { start: string; end: string } };

const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function BookingsPage() {
  const { user } = useUser();
  const { toast, show } = useToast();
  const [mode, setMode] = useState<"single" | "bundle">("single");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetId, setAssetId] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [conflict, setConflict] = useState<ConflictInfo | null>(null);
  const [liveConflict, setLiveConflict] = useState<ConflictInfo | null>(null);
  const [busy, setBusy] = useState(false);

  // bundle mode state
  const [bundleName, setBundleName] = useState("");
  const [selectedAssets, setSelectedAssets] = useState<Set<string>>(new Set());
  const [bundleConflicts, setBundleConflicts] = useState<Record<string, BundleConflictItem> | null>(null);

  useEffect(() => {
    api<{ assets: Asset[] }>("/api/assets?bookable=true").then((r) => r.ok && setAssets(r.data.assets));
  }, []);

  const loadBookings = useCallback(() => {
    const url = assetId ? `/api/bookings?assetId=${assetId}` : "/api/bookings";
    api<{ bookings: Booking[] }>(url).then((r) => r.ok && setBookings(r.data.bookings));
  }, [assetId]);
  useEffect(() => { loadBookings(); }, [loadBookings]);

  // Live overlap check (debounced 600ms)
  useEffect(() => {
    setLiveConflict(null);
    if (!assetId || !start || !end) return;
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate <= startDate) return;
    const timer = setTimeout(async () => {
      const r = await api<{ conflicts?: ConflictInfo['conflicts']; nextAvailable?: ConflictInfo['nextAvailable'] }>(
        `/api/bookings/check?assetId=${assetId}&startTime=${encodeURIComponent(startDate.toISOString())}&endTime=${encodeURIComponent(endDate.toISOString())}`
      );
      if (r.ok && r.data.conflicts && r.data.conflicts.length > 0) {
        setLiveConflict(r.data as ConflictInfo);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [assetId, start, end]);

  async function book(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setConflict(null);
    const r = await api<{ error?: string } & Partial<ConflictInfo>>("/api/bookings", {
      method: "POST",
      body: JSON.stringify({
        assetId,
        startTime: new Date(start).toISOString(),
        endTime: new Date(end).toISOString(),
      }),
    });
    setBusy(false);
    if (r.ok) {
      show("Booked ✓");
      setConflict(null);
      loadBookings();
    } else if (r.status === 409 && r.data.conflicts) {
      setConflict(r.data as ConflictInfo);
    } else {
      show(r.data.error ?? "Booking failed", "error");
    }
  }

  function acceptSuggestion() {
    if (!conflict) return;
    setStart(toLocalInput(new Date(conflict.nextAvailable.start)));
    setEnd(toLocalInput(new Date(conflict.nextAvailable.end)));
    setConflict(null);
  }

  function toggleAsset(id: string) {
    const next = new Set(selectedAssets);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelectedAssets(next);
  }

  async function bookBundle(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBundleConflicts(null);
    const items = Array.from(selectedAssets).map((id) => ({
      assetId: id,
      startTime: new Date(start).toISOString(),
      endTime: new Date(end).toISOString(),
    }));
    const r = await api<{ error?: string; conflicts?: Record<string, BundleConflictItem> }>("/api/bookings/bundle", {
      method: "POST",
      body: JSON.stringify({ name: bundleName, items }),
    });
    setBusy(false);
    if (r.ok) {
      show(`Bundle "${bundleName}" booked — ${items.length} resources reserved together`);
      setSelectedAssets(new Set()); setBundleName(""); setBundleConflicts(null);
      loadBookings();
    } else if (r.status === 409 && r.data.conflicts) {
      setBundleConflicts(r.data.conflicts);
      show("Bundle not booked — one or more resources conflict", "error");
    } else {
      show(r.data.error ?? "Bundle booking failed", "error");
    }
  }

  async function cancel(id: string) {
    const r = await api<{ error?: string }>(`/api/bookings/${id}/cancel`, { method: "POST" });
    if (r.ok) { show("Booking cancelled"); loadBookings(); }
    else show(r.data.error ?? "Failed", "error");
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Resource Booking</h1>

      <div className="flex gap-2">
        <button className={mode === "single" ? "btn-primary" : "btn-ghost"} onClick={() => setMode("single")}>Single resource</button>
        <button className={mode === "bundle" ? "btn-primary" : "btn-ghost"} onClick={() => setMode("bundle")}>
          <Layers size={14} /> Bundle booking
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {mode === "single" ? (
          <div className="card lg:col-span-2">
            <h2 className="mb-3 font-semibold">New booking</h2>
            <form onSubmit={book} className="space-y-3">
              <div>
                <label className="label">Bookable resource</label>
                <select className="input" value={assetId} onChange={(e) => { setAssetId(e.target.value); setConflict(null); }} required>
                  <option value="">Select resource…</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>{a.tag} — {a.name}{a.location ? ` (${a.location})` : ""}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Start</label>
                <input className="input" type="datetime-local" value={start} onChange={(e) => { setStart(e.target.value); setConflict(null); }} required />
              </div>
              <div>
                <label className="label">End</label>
                <input className="input" type="datetime-local" value={end} onChange={(e) => { setEnd(e.target.value); setConflict(null); }} required />
              </div>

              {conflict && (
                <div className="fade-up rounded-lg border border-danger/40 bg-danger/10 p-4 text-sm">
                  <p className="mb-2 flex items-center gap-2 font-semibold text-danger">
                    <XCircle size={16} /> SLOT UNAVAILABLE
                  </p>
                  {conflict.conflicts.map((c, i) => (
                    <p key={i} className="text-slate-300">
                      Booked {fmtDateTime(c.startTime)} – {fmtDateTime(c.endTime)} by <span className="font-medium">{c.bookedBy}</span>
                    </p>
                  ))}
                  <div className="mt-3 rounded-lg border border-success/40 bg-success/10 p-3">
                    <p className="font-medium text-success">
                      ✅ Next available: {fmtDateTime(conflict.nextAvailable.start)}
                    </p>
                    <button type="button" className="btn-success mt-2 text-xs" onClick={acceptSuggestion}>
                      Book {fmtDateTime(conflict.nextAvailable.start)} – {fmtDateTime(conflict.nextAvailable.end)} instead
                    </button>
                  </div>
                </div>
              )}

              {liveConflict && !conflict && (
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
                  ⚠ Slot conflict detected — {liveConflict.conflicts.length} existing booking(s) overlap this time.
                </div>
              )}

              <button className="btn-primary w-full justify-center" disabled={busy}>
                {busy ? "Checking…" : "Book"}
              </button>
            </form>
          </div>
        ) : (
          <div className="card lg:col-span-2">
            <h2 className="mb-1 font-semibold">Bundle booking</h2>
            <p className="mb-3 text-xs text-slate-400">Reserve multiple resources together for one event — all-or-nothing.</p>
            <form onSubmit={bookBundle} className="space-y-3">
              <div>
                <label className="label">Bundle name</label>
                <input className="input" value={bundleName} onChange={(e) => setBundleName(e.target.value)} placeholder="e.g. Client Demo Setup" required />
              </div>
              <div>
                <label className="label">Resources ({selectedAssets.size} selected, need 2+)</label>
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-line bg-bg p-2">
                  {assets.map((a) => (
                    <label key={a.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-white/5">
                      <input type="checkbox" checked={selectedAssets.has(a.id)} onChange={() => toggleAsset(a.id)} />
                      <span className="font-mono text-xs text-primary">{a.tag}</span> {a.name}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="label">Start</label>
                <input className="input" type="datetime-local" value={start} onChange={(e) => { setStart(e.target.value); setBundleConflicts(null); }} required />
              </div>
              <div>
                <label className="label">End</label>
                <input className="input" type="datetime-local" value={end} onChange={(e) => { setEnd(e.target.value); setBundleConflicts(null); }} required />
              </div>

              {bundleConflicts && (
                <div className="fade-up space-y-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
                  <p className="flex items-center gap-2 font-semibold text-danger">
                    <XCircle size={16} /> BUNDLE UNAVAILABLE — nothing was booked
                  </p>
                  {Object.entries(bundleConflicts).map(([id, c]) => (
                    <div key={id} className="border-t border-danger/20 pt-2 first:border-0 first:pt-0">
                      <p className="font-medium text-slate-200">{c.assetTag ?? id}{c.assetName ? ` — ${c.assetName}` : ""}</p>
                      {c.error && <p className="text-xs text-slate-400">{c.error}</p>}
                      {c.conflicts?.map((cc, i) => (
                        <p key={i} className="text-xs text-slate-400">Booked by {cc.bookedBy}, {fmtDateTime(cc.startTime)} – {fmtDateTime(cc.endTime)}</p>
                      ))}
                      {c.nextAvailable && (
                        <p className="text-xs text-success">Next free: {fmtDateTime(c.nextAvailable.start)}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <button className="btn-primary w-full justify-center" disabled={busy || selectedAssets.size < 2}>
                {busy ? "Checking…" : selectedAssets.size < 2 ? "Select at least 2 resources" : `Book bundle (${selectedAssets.size} resources)`}
              </button>
            </form>
          </div>
        )}

        <div className="card lg:col-span-3">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <CalendarClock size={16} /> {assetId ? "Bookings for selected resource" : "All bookings"}
          </h2>
          {bookings.length === 0 ? <EmptyState text="No bookings." /> : (
            <ul className="space-y-2">
              {bookings.map((b) => (
                <li key={b.id} className="flex items-center justify-between rounded-lg border border-line bg-bg p-3 text-sm">
                  <div>
                    <p className="font-medium">
                      <span className="font-mono text-xs text-primary">{b.asset.tag}</span> {b.asset.name}
                    </p>
                    <p className="text-xs text-slate-400">
                      {fmtDateTime(b.startTime)} → {fmtDateTime(b.endTime)} · {b.user.name}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill status={b.status === "UPCOMING" ? "RESERVED" : b.status === "ONGOING" ? "ALLOCATED" : "RETIRED"} />
                    {["UPCOMING", "ONGOING"].includes(b.status) &&
                      (b.user.id === user?.id || ["ADMIN", "ASSET_MANAGER"].includes(user?.role ?? "")) && (
                        <button className="btn-ghost text-xs" onClick={() => cancel(b.id)}>Cancel</button>
                      )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <BookingCalendar bookings={bookings} />
        </div>
      </div>
      {toast && <Toast {...toast} />}
    </div>
  );
}
