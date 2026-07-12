"use client";

import { useEffect, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { api } from "@/lib/client";
import { Spinner, EmptyState, Toast, useToast } from "@/components/ui";

type AuditItem = {
  id: string;
  cycleId: string;
  finding: string | null;
  notes: string | null;
  asset: { id: string; tag: string; name: string; location: string | null };
};

export default function MyAssignmentsPage() {
  const { toast, show } = useToast();
  const [items, setItems] = useState<AuditItem[] | null>(null);
  const [cycleName, setCycleName] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    api<{ assignments: AuditItem[]; cycleName?: string }>("/api/audits/my-assignments").then((r) => {
      if (r.ok) {
        setItems(r.data.assignments);
        setCycleName(r.data.cycleName ?? null);
      }
    });
  }

  async function updateFinding(cycleId: string, id: string, finding: string) {
    const r = await api<{ error?: string }>(`/api/audits/${cycleId}/items/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ finding }),
    });
    if (r.ok) {
      show("Finding saved");
      load();
    } else {
      show(r.data.error ?? "Failed to save", "error");
    }
  }

  if (!items) return <Spinner />;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <ClipboardCheck className="text-primary" />
        <h1 className="text-2xl font-bold">My Audit Assignments</h1>
      </div>

      {cycleName && <p className="text-sm text-slate-400">Current cycle: {cycleName}</p>}

      {items.length === 0 ? (
        <div className="card">
          <EmptyState text="You have no active audit assignments." />
        </div>
      ) : (
        <div className="card space-y-4">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-slate-400">
                <th className="pb-2 font-medium">Asset</th>
                <th className="pb-2 font-medium">Location</th>
                <th className="pb-2 font-medium">Status / Finding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-white/5">
                  <td className="py-3">
                    <span className="font-mono text-primary text-xs">{item.asset.tag}</span>
                    <br />
                    {item.asset.name}
                  </td>
                  <td className="py-3 text-slate-300">{item.asset.location ?? "—"}</td>
                  <td className="py-3">
                    <select
                      className="input py-1 text-sm bg-bg border-line w-auto"
                      value={item.finding ?? ""}
                      onChange={(e) => updateFinding(item.cycleId, item.id, e.target.value)}
                    >
                      <option value="" disabled>Pending...</option>
                      <option value="VERIFIED">Verified</option>
                      <option value="MISSING">Missing</option>
                      <option value="DAMAGED">Damaged</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {toast && <Toast {...toast} />}
    </div>
  );
}
