"use client";

import { useEffect, useState } from "react";
import { StatusPill } from "./ui";

const CYCLE = ["AVAILABLE", "ALLOCATED", "UNDER_MAINTENANCE", "RESERVED"];

export function AuthShell({ children }: { children: React.ReactNode }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setIdx((i) => (i + 1) % CYCLE.length), 1800);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex min-h-screen">
      <div className="hidden flex-1 flex-col justify-between border-r border-line bg-surface p-10 lg:flex">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary font-bold text-white">A</div>
            <span className="text-xl font-bold tracking-tight">AssetFlow</span>
          </div>
        </div>
        <div>
          <h1 className="max-w-md text-3xl font-bold leading-tight">
            Operational control for every asset your organization owns
          </h1>
          <p className="mt-4 max-w-md text-slate-400">
            Conflict-aware allocation, overlap-safe booking, AI-triaged maintenance, and a living
            timeline for every asset.
          </p>
          <div className="mt-8 flex items-center gap-3">
            <span className="text-sm text-slate-500">Live status:</span>
            <span key={idx} className="slide-in inline-block">
              <StatusPill status={CYCLE[idx]} />
            </span>
          </div>
        </div>
        <p className="text-xs text-slate-600">It&apos;s not a tracker. It&apos;s a guardian.</p>
      </div>
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
