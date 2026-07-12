"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, XCircle } from "lucide-react";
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

const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function BookingsPage() {
  const { user } = useUser();
  const { toast, show } = useToast();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetId, setAssetId] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [conflict, setConflict] = useState<ConflictInfo | null>(null);
  const [liveConflict, setLiveConflict] = useState<ConflictInfo | null>(null);
  const [busy, setBusy] = useState(false);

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

  async function cancel(id: string) {
    const r = await api<{ error?: string }>(`/api/bookings/${id}/cancel`, { method: "POST" });
    if (r.ok) { show("Booking cancelled"); loadBookings(); }
    else show(r.data.error ?? "Failed", "error");
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Resource Booking</h1>

      <div className="grid gap-6 lg:grid-cols-5">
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
