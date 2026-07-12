"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, Boxes, ArrowLeftRight, CalendarClock, Wrench,
  ClipboardCheck, BarChart3, Bell, Building2, LogOut,
} from "lucide-react";
import { api, useUser } from "@/lib/client";
import { RoleBadge } from "@/components/ui";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/assets", label: "Assets", icon: Boxes },
  { href: "/dashboard/allocations", label: "Allocation & Transfer", icon: ArrowLeftRight },
  { href: "/dashboard/bookings", label: "Bookings", icon: CalendarClock },
  { href: "/dashboard/maintenance", label: "Maintenance", icon: Wrench },
  { href: "/dashboard/audits", label: "Audits", icon: ClipboardCheck },
  { href: "/dashboard/reports", label: "Reports", icon: BarChart3 },
  { href: "/dashboard/activity", label: "Activity & Alerts", icon: Bell },
  { href: "/dashboard/admin", label: "Organization", icon: Building2, roles: ["ADMIN"] },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useUser();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const load = () => api<{ unread: number }>("/api/notifications").then((r) => r.ok && setUnread(r.data.unread));
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, []);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-surface">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-bold text-white">A</div>
          <span className="text-lg font-bold tracking-tight">AssetFlow</span>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {NAV.filter((n) => !n.roles || (user && n.roles.includes(user.role))).map((n) => {
            const active = pathname === n.href;
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active ? "bg-primary/15 text-primary" : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`}
              >
                <n.icon size={17} />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <button onClick={logout} className="mx-3 mb-4 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-white/5 hover:text-slate-200">
          <LogOut size={17} /> Log out
        </button>
      </aside>

      <div className="ml-60 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/80 px-6 py-3 backdrop-blur">
          <div className="text-sm text-slate-400">
            {user ? <>Signed in as <span className="font-medium text-slate-200">{user.name}</span></> : "…"}
          </div>
          <div className="flex items-center gap-3">
            {user && <RoleBadge role={user.role} />}
            <Link href="/dashboard/activity" className="relative rounded-lg border border-line p-2 text-slate-300 hover:bg-white/5">
              <Bell size={16} />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                  {unread}
                </span>
              )}
            </Link>
          </div>
        </header>
        <main className="p-6">{children}</main>
      </div>
    </div>
  );
}
