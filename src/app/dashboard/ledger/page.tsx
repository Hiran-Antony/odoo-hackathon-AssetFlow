"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, Link2, RefreshCw } from "lucide-react";
import { api, fmtDateTime } from "@/lib/client";
import { Spinner, EmptyState } from "@/components/ui";

type VerifyResult = { valid: boolean; totalEntries: number; brokenAtSeq: number | null; reason: string | null };
type Entry = {
  id: string; seq: number; eventType: string; assetId: string | null;
  asset: { tag: string; name: string } | null;
  actorUserId: string; actorName: string; payload: Record<string, unknown>;
  prevHash: string; hash: string; createdAt: string;
};

const EVENT_LABEL: Record<string, string> = {
  ALLOCATED: "Asset Allocated",
  RETURNED: "Asset Returned",
  TRANSFERRED: "Custody Transferred",
  MARKETPLACE_CLAIMED: "Marketplace Claim",
  AUDIT_FINDING: "Audit Finding Recorded",
  AUDIT_LOST: "Marked Lost (Audit)",
  MAINTENANCE_APPROVED: "Maintenance Approved",
  MAINTENANCE_RESOLVED: "Maintenance Resolved",
};

export default function LedgerPage() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [verify, setVerify] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ entries: Entry[]; verify: VerifyResult }>("/api/ledger").then((r) => {
      if (r.ok) { setEntries(r.data.entries); setVerify(r.data.verify); }
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  async function reVerify() {
    setVerifying(true);
    const r = await api<{ verify: VerifyResult }>("/api/ledger/verify", { method: "POST" });
    if (r.ok) setVerify(r.data.verify);
    setVerifying(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Trust Ledger</h1>
        <p className="text-sm text-slate-400">
          A tamper-evident hash chain over every custody-changing event — each entry&apos;s hash covers its own data
          plus the previous entry&apos;s hash, so editing history after the fact breaks the chain from that point forward.
        </p>
      </div>

      <div className={`card flex items-center justify-between ${verify && !verify.valid ? "border-danger/50 bg-danger/10" : "border-success/40 bg-success/10"}`}>
        {!verify ? (
          <Spinner />
        ) : verify.valid ? (
          <div className="flex items-center gap-3">
            <ShieldCheck size={28} className="text-success" />
            <div>
              <p className="font-semibold text-success">Chain verified — no tampering detected</p>
              <p className="text-xs text-slate-400">{verify.totalEntries} entries, hashes recomputed and confirmed unbroken from genesis.</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <ShieldAlert size={28} className="text-danger" />
            <div>
              <p className="font-semibold text-danger">Chain integrity broken at entry #{verify.brokenAtSeq}</p>
              <p className="text-xs text-slate-400">{verify.reason}</p>
            </div>
          </div>
        )}
        <button className="btn-ghost text-xs" onClick={reVerify} disabled={verifying}>
          <RefreshCw size={13} className={verifying ? "animate-spin" : ""} /> Re-verify
        </button>
      </div>

      <div className="card overflow-x-auto p-0">
        <h2 className="p-4 pb-2 flex items-center gap-2 font-semibold">
          <Link2 size={16} className="text-primary" /> Chain (most recent first)
        </h2>
        {!entries ? <Spinner /> : entries.length === 0 ? <EmptyState text="No ledger entries yet — actions like allocations, transfers, and audits will appear here." /> : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">#</th><th className="th">Event</th><th className="th">Asset</th>
                <th className="th">Actor</th><th className="th">When</th><th className="th">Hash</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <Fragment key={e.id}>
                  <tr className="cursor-pointer hover:bg-white/5" onClick={() => setExpanded(expanded === e.id ? null : e.id)}>
                    <td className="td font-mono text-xs text-slate-500">#{e.seq}</td>
                    <td className="td font-medium">{EVENT_LABEL[e.eventType] ?? e.eventType}</td>
                    <td className="td">
                      {e.asset ? <><span className="font-mono text-xs text-primary">{e.asset.tag}</span> {e.asset.name}</> : "—"}
                    </td>
                    <td className="td text-slate-400">{e.actorName}</td>
                    <td className="td text-slate-400">{fmtDateTime(e.createdAt)}</td>
                    <td className="td font-mono text-xs text-slate-500">{e.hash.slice(0, 12)}…</td>
                  </tr>
                  {expanded === e.id && (
                    <tr className="bg-bg">
                      <td colSpan={6} className="td">
                        <div className="space-y-1 text-xs">
                          <p><span className="text-slate-500">Full hash:</span> <span className="font-mono">{e.hash}</span></p>
                          <p><span className="text-slate-500">Previous hash:</span> <span className="font-mono">{e.prevHash}</span></p>
                          <p><span className="text-slate-500">Payload:</span> <span className="font-mono">{JSON.stringify(e.payload)}</span></p>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
