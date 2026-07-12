"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, ScrollText, Package, Wrench, CalendarClock, AlertTriangle, ArrowLeftRight, Download, Search, Filter } from "lucide-react";
import { api, fmtDateTime, useUser } from "@/lib/client";
import { Spinner, EmptyState } from "@/components/ui";

type Notification = { id: string; title: string; message: string; read: boolean; type: string; createdAt: string };
type Log = { id: string; action: string; createdAt: string; user: { name: string }; asset: { tag: string } | null };

const TYPE_ICON: Record<string, typeof Bell> = {
  ASSET: Package, MAINTENANCE: Wrench, BOOKING: CalendarClock, OVERDUE: AlertTriangle, TRANSFER: ArrowLeftRight, ROLE: Bell,
};

function groupNotifications(notifications: Notification[]) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 7);

  const today: Notification[] = [];
  const thisWeek: Notification[] = [];
  const earlier: Notification[] = [];

  for (const n of notifications) {
    const d = new Date(n.createdAt);
    if (d >= todayStart) today.push(n);
    else if (d >= weekStart) thisWeek.push(n);
    else earlier.push(n);
  }
  return { today, thisWeek, earlier };
}

function downloadCSV(logs: Log[]) {
  const rows = [
    ["User", "Action", "Asset", "Date"],
    ...logs.map(l => [l.user.name, l.action, l.asset?.tag ?? "", fmtDateTime(l.createdAt)])
  ];
  const csv = rows.map(r => r.map(c => `"${c}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = "activity-log.csv"; a.click();
  URL.revokeObjectURL(url);
}

export default function ActivityPage() {
  const { user } = useUser();
  const [tab, setTab] = useState<"notifications" | "activity">("notifications");
  const [notifications, setNotifications] = useState<Notification[] | null>(null);
  const [logs, setLogs] = useState<Log[] | null>(null);
  const [logSearch, setLogSearch] = useState("");
  const [logAction, setLogAction] = useState("");
  const [logDate, setLogDate] = useState("");

  const load = useCallback(() => {
    api<{ notifications: Notification[] }>("/api/notifications").then((r) => r.ok && setNotifications(r.data.notifications));
    api<{ logs: Log[] }>("/api/activity").then((r) => r.ok && setLogs(r.data.logs));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function markAllRead() {
    await api("/api/notifications", { method: "PATCH" });
    load();
  }

  const showActivityTab = user && ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"].includes(user.role);

  const filteredLogs = (logs ?? []).filter(l => {
    const matchSearch = !logSearch || l.user.name.toLowerCase().includes(logSearch.toLowerCase()) || l.action.toLowerCase().includes(logSearch.toLowerCase()) || (l.asset?.tag ?? "").toLowerCase().includes(logSearch.toLowerCase());
    const matchAction = !logAction || l.action.toLowerCase().includes(logAction.toLowerCase());
    const matchDate = !logDate || new Date(l.createdAt).toISOString().startsWith(logDate);
    return matchSearch && matchAction && matchDate;
  });

  const grouped = notifications ? groupNotifications(notifications) : null;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Activity &amp; Alerts</h1>

      <div className="flex gap-2">
        <button className={tab === "notifications" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("notifications")}>
          <Bell size={15} /> My notifications
          {notifications && notifications.filter((n) => !n.read).length > 0 && (
            <span className="rounded-full bg-danger px-1.5 text-xs font-bold text-white">
              {notifications.filter((n) => !n.read).length}
            </span>
          )}
        </button>
        {showActivityTab && (
          <button className={tab === "activity" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("activity")}>
            <ScrollText size={15} /> Activity log
          </button>
        )}
      </div>

      {tab === "notifications" ? (
        <div className="card">
          <div className="mb-3 flex justify-end">
            <button className="btn-ghost text-xs" onClick={markAllRead}>Mark all read</button>
          </div>
          {!notifications ? <Spinner /> : notifications.length === 0 ? <EmptyState text="No notifications." /> : (
            <div className="space-y-4">
              {grouped && grouped.today.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-primary">Today</p>
                  <ul className="space-y-2">
                    {grouped.today.map(n => <NotifItem key={n.id} n={n} />)}
                  </ul>
                </div>
              )}
              {grouped && grouped.thisWeek.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">This Week</p>
                  <ul className="space-y-2">
                    {grouped.thisWeek.map(n => <NotifItem key={n.id} n={n} />)}
                  </ul>
                </div>
              )}
              {grouped && grouped.earlier.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Earlier</p>
                  <ul className="space-y-2">
                    {grouped.earlier.map(n => <NotifItem key={n.id} n={n} />)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-48">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-8"
                placeholder="Search user, action, asset tag…"
                value={logSearch}
                onChange={e => setLogSearch(e.target.value)}
              />
            </div>
            <select className="input w-48" value={logAction} onChange={e => setLogAction(e.target.value)}>
              <option value="">All actions</option>
              <option value="allocated">Allocation</option>
              <option value="transfer">Transfer</option>
              <option value="maintenance">Maintenance</option>
              <option value="audit">Audit</option>
              <option value="booking">Booking</option>
            </select>
            <input
              className="input w-40"
              type="date"
              value={logDate}
              onChange={e => setLogDate(e.target.value)}
              title="Filter by date"
            />
            <button
              className="btn-ghost text-xs"
              onClick={() => filteredLogs && downloadCSV(filteredLogs)}
              title="Export CSV"
            >
              <Download size={14} /> Export
            </button>
          </div>
          {!logs ? <Spinner /> : filteredLogs.length === 0 ? <EmptyState text="No activity matches your filters." /> : (
            <ul className="space-y-3">
              {filteredLogs.map((l) => (
                <li key={l.id} className="flex gap-3 border-b border-line pb-3 text-sm last:border-0">
                  <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  <div>
                    <p><span className="font-medium">{l.user.name}</span> — {l.action}</p>
                    <p className="text-xs text-slate-500">
                      {l.asset && <span className="mr-2 font-mono text-primary">{l.asset.tag}</span>}
                      {fmtDateTime(l.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function NotifItem({ n }: { n: { id: string; title: string; message: string; read: boolean; type: string; createdAt: string } }) {
  const Icon = TYPE_ICON[n.type] ?? Bell;
  return (
    <li className={`flex gap-3 rounded-lg border p-3 ${n.read ? "border-line bg-bg" : "border-primary/40 bg-primary/10"}`}>
      <Icon size={16} className={`mt-0.5 shrink-0 ${n.type === "OVERDUE" ? "text-danger" : "text-primary"}`} />
      <div>
        <p className="text-sm font-medium">{n.title}</p>
        <p className="text-sm text-slate-400">{n.message}</p>
        <p className="mt-1 text-xs text-slate-500">{new Date(n.createdAt).toLocaleString()}</p>
      </div>
    </li>
  );
}
