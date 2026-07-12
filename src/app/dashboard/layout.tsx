"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import {
  LayoutDashboard, Boxes, ArrowLeftRight, CalendarClock, Wrench,
  ClipboardCheck, BarChart3, Bell, Building2, LogOut, Menu, X, Sun, Moon, Store, Link2, UserMinus,
} from "lucide-react";
import { api, useUser } from "@/lib/client";
import { RoleBadge } from "@/components/ui";
import ChatWidget from "@/components/ChatWidget";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/assets", label: "Assets", icon: Boxes },
  { href: "/dashboard/allocations", label: "Allocation & Transfer", icon: ArrowLeftRight },
  { href: "/dashboard/bookings", label: "Bookings", icon: CalendarClock },
  { href: "/dashboard/marketplace", label: "Marketplace", icon: Store },
  { href: "/dashboard/maintenance", label: "Maintenance", icon: Wrench },
  { href: "/dashboard/audits", label: "Audits", icon: ClipboardCheck },
  { href: "/dashboard/offboarding", label: "Offboarding", icon: UserMinus },
  { href: "/dashboard/reports", label: "Reports", icon: BarChart3 },
  { href: "/dashboard/activity", label: "Activity & Alerts", icon: Bell },
  { href: "/dashboard/ledger", label: "Trust Ledger", icon: Link2 },
  { href: "/dashboard/admin", label: "Organization", icon: Building2, roles: ["ADMIN"] },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useUser();
  const [unread, setUnread] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(true);

  useEffect(() => {
    const load = () => api<{ unread: number }>("/api/notifications").then((r) => r.ok && setUnread(r.data.unread));
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    // Close sidebar on route change (mobile)
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.documentElement.classList.toggle("light-mode", !darkMode);
  }, [darkMode]);

  async function logout() {
    // Two session cookies exist: the legacy assetflow_token (read by API
    // routes) and NextAuth's session token (checked by the middleware).
    // Clearing only one leaves the middleware bouncing /login back to
    // /dashboard — the "can't sign out" bug.
    await api("/api/auth/logout", { method: "POST" });
    await signOut({ redirect: false });
    window.location.href = "/login";
  }

  const navItems = NAV.filter((n) => !n.roles || (user && n.roles.includes(user.role)));

  const Sidebar = () => (
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-surface transition-transform duration-300 ${
      sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
    }`}>
      <div className="flex items-center gap-2 px-5 py-5">
        <img src="/logo.jpg" alt="AssetFlow Logo" className="h-8 w-8 rounded-lg object-cover" />
        <span className="text-lg font-bold tracking-tight">AssetFlow</span>
        <button
          className="ml-auto md:hidden text-slate-400 hover:text-white"
          onClick={() => setSidebarOpen(false)}
        >
          <X size={18} />
        </button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {navItems.map((n) => {
          const active = pathname === n.href || (n.href !== "/dashboard" && pathname.startsWith(n.href));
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
              {n.href === "/dashboard/activity" && unread > 0 && (
                <span className="ml-auto rounded-full bg-danger px-1.5 text-[10px] font-bold text-white">{unread}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <button onClick={logout} className="mx-3 mb-4 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-white/5 hover:text-slate-200">
        <LogOut size={17} /> Log out
      </button>
    </aside>
  );

  return (
    <div className="flex min-h-screen">
      <Sidebar />

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex-1 md:ml-60">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/80 px-4 py-3 backdrop-blur md:px-6">
          <div className="flex items-center gap-3">
            <button
              className="md:hidden rounded-lg border border-line p-2 text-slate-300 hover:bg-white/5"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={18} />
            </button>
            <div className="text-sm text-slate-400 hidden md:block">
              {user ? <>Signed in as <span className="font-medium text-slate-200">{user.name}</span></> : "…"}
            </div>
          </div>
          <div className="flex items-center gap-3">
            {user && <RoleBadge role={user.role} />}
            <button
              className="rounded-lg border border-line p-2 text-slate-300 hover:bg-white/5"
              onClick={() => setDarkMode(!darkMode)}
              title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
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
        <main className="p-4 md:p-6">{children}</main>
      </div>
      <ChatWidget />
    </div>
  );
}
