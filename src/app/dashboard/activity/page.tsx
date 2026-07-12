"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, ScrollText, Package, Wrench, CalendarClock, AlertTriangle, ArrowLeftRight } from "lucide-react";
import { api, fmtDateTime, useUser } from "@/lib/client";
import { Spinner, EmptyState } from "@/components/ui";

type Notification = { id: string; title: string; message: string; read: boolean; type: string; createdAt: string };
type Log = { id: string; action: string; createdAt: string; user: { name: string }; asset: { tag: string } | null };

const TYPE_ICON: Record<string, typeof Bell> = {
  ASSET: Package, MAINTENANCE: Wrench, BOOKING: CalendarClock, OVERDUE: AlertTriangle, TRANSFER: ArrowLeftRight, ROLE: Bell,
};

export default function ActivityPage() {
  const { user } = useUser();
  const [tab, setTab] = useState<"notifications" | "activity">("notifications");
  const [notifications, setNotifications] = useState<Notification[] | null>(null);
  const [logs, setLogs] = useState<Log[] | null>(null);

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
            <ul className="space-y-2">
              {notifications.map((n) => {
                const Icon = TYPE_ICON[n.type] ?? Bell;
                return (
                  <li key={n.id} className={`flex gap-3 rounded-lg border p-3 ${n.read ? "border-line bg-bg" : "border-primary/40 bg-primary/10"}`}>
                    <Icon size={16} className={`mt-0.5 shrink-0 ${n.type === "OVERDUE" ? "text-danger" : "text-primary"}`} />
                    <div>
                      <p className="text-sm font-medium">{n.title}</p>
                      <p className="text-sm text-slate-400">{n.message}</p>
                      <p className="mt-1 text-xs text-slate-500">{fmtDateTime(n.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="card">
          {!logs ? <Spinner /> : logs.length === 0 ? <EmptyState text="No activity." /> : (
            <ul className="space-y-3">
              {logs.map((l) => (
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
