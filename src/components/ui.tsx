"use client";

import { useEffect, useRef, useState } from "react";
import { STATUS_COLORS } from "@/lib/constants";

export function StatusPill({ status }: { status: string }) {
  const color = STATUS_COLORS[status] ?? "#64748B";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-semibold"
      style={{ backgroundColor: `${color}22`, color, border: `1px solid ${color}44` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function RoleBadge({ role }: { role: string }) {
  const colors: Record<string, string> = {
    ADMIN: "#EF4444",
    ASSET_MANAGER: "#6366F1",
    DEPARTMENT_HEAD: "#F59E0B",
    EMPLOYEE: "#10B981",
  };
  const c = colors[role] ?? "#64748B";
  return (
    <span
      className="rounded px-2 py-0.5 text-xs font-semibold"
      style={{ backgroundColor: `${c}22`, color: c, border: `1px solid ${c}44` }}
    >
      {role.replace(/_/g, " ")}
    </span>
  );
}

/** Animated count-up number for KPI cards. */
export function CountUp({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value) { setDisplay(value); return; }
    const steps = 20;
    let i = 0;
    const id = setInterval(() => {
      i++;
      setDisplay(Math.round(from + ((value - from) * i) / steps));
      if (i >= steps) clearInterval(id);
    }, 25);
    return () => clearInterval(id);
  }, [value]);
  return <span>{display}</span>;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className={`card fade-up max-h-[85vh] w-full overflow-y-auto ${wide ? "max-w-2xl" : "max-w-md"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex justify-center p-8">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-primary" />
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="p-6 text-center text-sm text-slate-500">{text}</p>;
}

export function Toast({ message, kind }: { message: string; kind: "success" | "error" }) {
  return (
    <div
      className={`fade-up fixed bottom-6 right-6 z-[60] rounded-lg border px-4 py-3 text-sm font-medium shadow-lg ${
        kind === "success"
          ? "border-success/40 bg-[#10B98122] text-success"
          : "border-danger/40 bg-[#EF444422] text-danger"
      }`}
    >
      {message}
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState<{ message: string; kind: "success" | "error" } | null>(null);
  const show = (message: string, kind: "success" | "error" = "success") => {
    setToast({ message, kind });
    setTimeout(() => setToast(null), 3500);
  };
  return { toast, show };
}
