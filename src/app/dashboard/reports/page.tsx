"use client";

import { useEffect, useState } from "react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis,
  Tooltip, LineChart, Line, CartesianGrid,
} from "recharts";
import { api } from "@/lib/client";
import { Spinner, EmptyState } from "@/components/ui";
import { STATUS_COLORS } from "@/lib/constants";

type Report = {
  statusDonut: { name: string; value: number }[];
  maintByCategory: { name: string; value: number }[];
  deptAllocation: { name: string; value: number }[];
  allocationTrend: { date: string; count: number }[];
  retirementCandidates: { id: string; tag: string; name: string; discrepancyCount: number; status: string }[];
  totals: { assets: number; value: number };
};

const TOOLTIP_STYLE = {
  backgroundColor: "#1A1D26",
  border: "1px solid #2A2D3A",
  borderRadius: 8,
  color: "#F1F5F9",
};

export default function ReportsPage() {
  const [data, setData] = useState<Report | null>(null);

  useEffect(() => {
    api<Report>("/api/reports").then((r) => r.ok && setData(r.data));
  }, []);

  if (!data) return <Spinner />;

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">Reports &amp; Analytics</h1>
        <p className="text-sm text-slate-400">
          {data.totals.assets} assets · ₹{data.totals.value.toLocaleString()} total value
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-2 font-semibold">Asset status distribution</h2>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={data.statusDonut} dataKey="value" nameKey="name" innerRadius={60} outerRadius={95} paddingAngle={3}>
                {data.statusDonut.map((e) => (
                  <Cell key={e.name} fill={STATUS_COLORS[e.name] ?? "#64748B"} stroke="transparent" />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
            </PieChart>
          </ResponsiveContainer>
          <div className="flex flex-wrap gap-3 text-xs">
            {data.statusDonut.map((e) => (
              <span key={e.name} className="flex items-center gap-1 text-slate-400">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[e.name] ?? "#64748B" }} />
                {e.name.replace(/_/g, " ")} ({e.value})
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          <h2 className="mb-2 font-semibold">Allocation activity — last 30 days</h2>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={data.allocationTrend}>
              <CartesianGrid stroke="#2A2D3A" strokeDasharray="3 3" />
              <XAxis dataKey="date" stroke="#64748B" fontSize={11} interval={4} />
              <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="count" stroke="#6366F1" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <h2 className="mb-2 font-semibold">Maintenance frequency by category</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.maintByCategory}>
              <CartesianGrid stroke="#2A2D3A" strokeDasharray="3 3" />
              <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
              <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#ffffff08" }} />
              <Bar dataKey="value" fill="#F59E0B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <h2 className="mb-2 font-semibold">Assets by department</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.deptAllocation} layout="vertical">
              <CartesianGrid stroke="#2A2D3A" strokeDasharray="3 3" />
              <XAxis type="number" stroke="#64748B" fontSize={11} allowDecimals={false} />
              <YAxis type="category" dataKey="name" stroke="#64748B" fontSize={11} width={90} />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#ffffff08" }} />
              <Bar dataKey="value" fill="#6366F1" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2 className="mb-3 font-semibold text-danger">⚠ Retirement candidates (repeat audit discrepancies)</h2>
        {data.retirementCandidates.length === 0 ? (
          <EmptyState text="No assets flagged across multiple audit cycles." />
        ) : (
          <ul className="space-y-2">
            {data.retirementCandidates.map((a) => (
              <li key={a.id} className="flex items-center justify-between rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm">
                <span>
                  <span className="font-mono text-xs text-primary">{a.tag}</span>{" "}
                  <span className="font-medium">{a.name}</span>
                </span>
                <span className="font-bold text-danger">Flagged in {a.discrepancyCount} audit cycles</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
