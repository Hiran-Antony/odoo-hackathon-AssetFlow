"use client";

import { useEffect, useRef, useState } from "react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis,
  Tooltip, LineChart, Line, CartesianGrid,
} from "recharts";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { api } from "@/lib/client";
import { Spinner, EmptyState } from "@/components/ui";
import { STATUS_COLORS } from "@/lib/constants";
import { Sparkles, Download, FileText, TrendingUp, CalendarClock } from "lucide-react";

type Report = {
  statusDonut: { name: string; value: number }[];
  maintByCategory: { name: string; value: number }[];
  deptAllocation: { name: string; value: number }[];
  allocationTrend: { date: string; count: number }[];
  retirementCandidates: { id: string; tag: string; name: string; discrepancyCount: number; status: string }[];
  totals: { assets: number; value: number };
};

type ConflictForecastItem = {
  assetId: string; tag: string; name: string; location: string | null;
  riskLevel: "High" | "Medium"; reason: string; predictedDate: string;
};
type DemandTrendItem = {
  categoryId: string; categoryName: string; allocationsLast30: number; allocationsPrev30: number;
  growthRate: number; availableCount: number; totalCount: number; shortageRisk: boolean;
};
type Forecast = { conflictForecast: ConflictForecastItem[]; demandTrend: DemandTrendItem[] };

type AuditReport = {
  title: string;
  executive_summary: string;
  sections: { heading: string; content: string }[];
  generated_timestamp: string;
  markdown: string;
  source: string;
};

const TOOLTIP_STYLE = {
  backgroundColor: "#1A1D26",
  border: "1px solid #2A2D3A",
  borderRadius: 8,
  color: "#F1F5F9",
};

export default function ReportsPage() {
  const [data, setData] = useState<Report | null>(null);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const auditReportRef = useRef<HTMLDivElement>(null);
  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditCooldown, setAuditCooldown] = useState(false);
  const [auditError, setAuditError] = useState("");

  useEffect(() => {
    api<Report>("/api/reports").then((r) => r.ok && setData(r.data));
    api<Forecast>("/api/reports/forecast").then((r) => r.ok && setForecast(r.data));
  }, []);

  async function generateReport() {
    if (auditCooldown) return;
    setAuditLoading(true);
    setAuditError("");
    setAuditReport(null);
    setAuditCooldown(true);

    try {
      const r = await api<AuditReport>("/api/ai/audit-report", { method: "POST" });
      if (r.ok && r.data.title) {
        setAuditReport(r.data);
      } else {
        setAuditError("Report generation failed. Try again or contact support.");
        setAuditCooldown(false);
      }
    } catch {
      setAuditError("Report generation failed. Try again or contact support.");
      setAuditCooldown(false);
    }
    setAuditLoading(false);
    setTimeout(() => setAuditCooldown(false), 30000); // 30s cooldown
  }

  async function downloadCardPDF(id: string, filename: string) {
    const el = document.getElementById(id);
    if (!el) return;
    try {
      const canvas = await html2canvas(el, { backgroundColor: "#1A1D26", scale: 2 });
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("l", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
      pdf.save(`${filename}.pdf`);
    } catch (e) {
      console.error("PDF generation failed", e);
    }
  }

  async function downloadPDF() {
    if (!auditReport) return;
    const el = document.getElementById("pdf-export-container");
    if (!el) return;
    try {
      const canvas = await html2canvas(el, {
        backgroundColor: "#ffffff",
        scale: 2,
      });
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgHeight = (canvas.height * pdfWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);
        heightLeft -= pageHeight;
      }
      
      pdf.save(`audit-report-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (e) {
      console.error("PDF generation failed", e);
    }
  }

  if (!data) return <Spinner />;

  return (
    <div className="space-y-6" ref={reportRef}>
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">Reports &amp; Analytics</h1>
        <p className="text-sm text-slate-400">
          {data.totals.assets} assets · ₹{data.totals.value.toLocaleString()} total value
        </p>
      </div>

      {/* PREDICTIVE ANALYTICS — heuristic forecasts from historical patterns, no AI call */}
      {forecast && (forecast.conflictForecast.length > 0 || forecast.demandTrend.some((d) => d.shortageRisk)) && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <CalendarClock size={16} className="text-primary" /> Conflict Forecast
            </h2>
            {forecast.conflictForecast.length === 0 ? (
              <EmptyState text="No recurring booking patterns detected yet." />
            ) : (
              <ul className="space-y-2">
                {forecast.conflictForecast.slice(0, 6).map((f) => (
                  <li
                    key={f.assetId}
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{
                      borderColor: f.riskLevel === "High" ? "#EF444455" : "#F59E0B55",
                      backgroundColor: f.riskLevel === "High" ? "#EF444412" : "#F59E0B12",
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-medium">
                        <span className="font-mono text-xs text-primary">{f.tag}</span> {f.name}
                      </p>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        style={{ color: f.riskLevel === "High" ? "#EF4444" : "#F59E0B" }}
                      >
                        {f.riskLevel.toUpperCase()} RISK
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{f.reason}</p>
                    <p className="text-xs text-slate-500">
                      Predicted contested date: {new Date(f.predictedDate).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <TrendingUp size={16} className="text-primary" /> Demand Trend by Category
            </h2>
            <ul className="space-y-2">
              {forecast.demandTrend.filter((d) => d.allocationsLast30 > 0 || d.allocationsPrev30 > 0).map((d) => (
                <li
                  key={d.categoryId}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                    d.shortageRisk ? "border-danger/40 bg-danger/10" : "border-line bg-bg"
                  }`}
                >
                  <div>
                    <p className="font-medium">{d.categoryName}</p>
                    <p className="text-xs text-slate-400">
                      {d.allocationsLast30} allocations (last 30d) vs {d.allocationsPrev30} (prior 30d) ·{" "}
                      {d.availableCount}/{d.totalCount} available
                    </p>
                  </div>
                  <span className={`text-xs font-bold ${d.shortageRisk ? "text-danger" : d.growthRate > 0 ? "text-success" : "text-slate-500"}`}>
                    {d.growthRate >= 0 ? "+" : ""}{Math.round(d.growthRate * 100)}%
                    {d.shortageRisk && " ⚠ shortage risk"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card" id="chart-status">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Asset status distribution</h2>
            <button className="btn-ghost text-xs" onClick={() => downloadCardPDF("chart-status", "status-distribution")}>
              <Download size={12} /> PDF
            </button>
          </div>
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

        <div className="card" id="chart-allocation">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Allocation activity — last 30 days</h2>
            <button className="btn-ghost text-xs" onClick={() => downloadCardPDF("chart-allocation", "allocation-trend")}>
              <Download size={12} /> PDF
            </button>
          </div>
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

        <div className="card" id="chart-maint">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Maintenance frequency by category</h2>
            <button className="btn-ghost text-xs" onClick={() => downloadCardPDF("chart-maint", "maintenance-frequency")}>
              <Download size={12} /> PDF
            </button>
          </div>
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

        <div className="card" id="chart-dept">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Assets by department</h2>
            <button className="btn-ghost text-xs" onClick={() => downloadCardPDF("chart-dept", "assets-by-dept")}>
              <Download size={12} /> PDF
            </button>
          </div>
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

      <div className="card" id="chart-retirement">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-danger">⚠ Retirement candidates (repeat audit discrepancies)</h2>
          <button className="btn-ghost text-xs" onClick={() => downloadCardPDF("chart-retirement", "retirement-candidates")}>
            <Download size={12} /> PDF
          </button>
        </div>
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

      {/* AI AUDIT REPORT */}
      <div className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold">
            <FileText size={16} className="text-primary" />
            AI Audit Report
          </h2>
          <div className="flex gap-2">
            {auditReport && (
              <button className="flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-xs font-medium text-slate-200 transition-colors hover:bg-white/5" onClick={downloadPDF}>
                <Download size={13} /> Download PDF
              </button>
            )}
            <button
              className="flex h-9 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-medium text-white transition-all hover:bg-indigo-500 disabled:opacity-50"
              onClick={generateReport}
              disabled={auditCooldown || auditLoading}
            >
              <Sparkles size={13} />
              {auditLoading ? "Generating…" : auditCooldown ? "Cooldown…" : "Generate Report"}
            </button>
          </div>
        </div>

        {auditLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-sm text-slate-400">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-primary" />
            Generating AI audit report…
          </div>
        )}

        {auditError && (
          <p className="text-sm text-danger py-2">{auditError}</p>
        )}

        {auditReport && (
          <div className="fade-up space-y-4" ref={auditReportRef}>
            <div className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-3">
              <h3 className="text-lg font-bold text-primary">{auditReport.title}</h3>
              <p className="mt-1 text-xs text-slate-400">
                Generated: {new Date(auditReport.generated_timestamp).toLocaleString()}
                {auditReport.source === "ai" && " · AI-generated ✨"}
              </p>
            </div>

            <div className="rounded-lg border border-line bg-bg p-4">
              <h4 className="text-sm font-semibold text-slate-300 mb-2">Executive Summary</h4>
              <p className="text-sm text-slate-300 leading-relaxed">{auditReport.executive_summary}</p>
            </div>

            {auditReport.sections.map((section, i) => (
              <div key={i} className="rounded-lg border border-line bg-bg p-4">
                <h4 className="text-sm font-semibold text-slate-300 mb-2">{section.heading}</h4>
                <div className="prose prose-sm prose-invert max-w-none text-slate-300 text-sm [&_table]:w-full [&_table]:text-xs [&_th]:text-left [&_th]:px-2 [&_th]:py-2 [&_th]:border-b [&_th]:border-line [&_th]:text-slate-400 [&_td]:px-2 [&_td]:py-2 [&_td]:border-b [&_td]:border-line/50 [&_li]:text-slate-300 [&_strong]:text-slate-200 mt-2">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{section.content}</ReactMarkdown>
                </div>
              </div>
            ))}

            {/* Off-screen perfect PDF container */}
            <div className="absolute left-[-9999px] top-[-9999px]">
              <div id="pdf-export-container" className="w-[800px] bg-white p-12 text-black" style={{ fontFamily: "Arial, sans-serif" }}>
                <h1 className="text-3xl font-bold mb-2 text-black">{auditReport.title}</h1>
                <p className="text-sm text-gray-500 mb-8 pb-4 border-b border-gray-200">
                  Generated: {new Date(auditReport.generated_timestamp).toLocaleString()} {auditReport.source === "ai" && "· AI-generated"}
                </p>
                <div className="mb-8">
                  <h2 className="text-xl font-bold mb-3 text-black">Executive Summary</h2>
                  <p className="text-base text-gray-800 leading-relaxed">{auditReport.executive_summary}</p>
                </div>
                {auditReport.sections.map((section, i) => (
                  <div key={i} className="mb-8">
                    <h2 className="text-xl font-bold mb-3 text-black">{section.heading}</h2>
                    <div className="prose prose-base max-w-none text-gray-800 leading-relaxed [&_table]:w-full [&_th]:text-left [&_th]:pb-2 [&_th]:border-b-2 [&_th]:border-gray-300 [&_td]:py-2 [&_td]:border-b [&_td]:border-gray-200">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{section.content}</ReactMarkdown>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {!auditReport && !auditLoading && !auditError && (
          <EmptyState text="Click 'Generate Report' to create an AI-powered audit report." />
        )}
      </div>
    </div>
  );
}
