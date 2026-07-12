import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";
import { summarizeAudit } from "@/lib/aiService";
import { appendLedgerEntry } from "@/lib/ledger";

// Close cycle: MISSING → LOST, DAMAGED → discrepancyCount++, AI summary generated.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER"]);
  if (isErrorResponse(user)) return user;

  const cycle = await prisma.auditCycle.findUnique({
    where: { id: params.id },
    include: { items: { include: { asset: true } } },
  });
  if (!cycle) return NextResponse.json({ error: "Audit cycle not found" }, { status: 404 });
  if (cycle.status === "CLOSED") return NextResponse.json({ error: "Already closed" }, { status: 400 });

  const ops = [];
  for (const item of cycle.items) {
    if (item.finding === "MISSING") {
      ops.push(prisma.asset.update({
        where: { id: item.assetId },
        data: { status: "LOST", discrepancyCount: { increment: 1 } },
      }));
    } else if (item.finding === "DAMAGED") {
      ops.push(prisma.asset.update({
        where: { id: item.assetId },
        data: { discrepancyCount: { increment: 1 }, condition: "Needs Repair" },
      }));
    }
  }
  await prisma.$transaction(ops);

  for (const item of cycle.items) {
    if (item.finding === "MISSING") {
      await appendLedgerEntry("AUDIT_LOST", user.id, { assetTag: item.asset.tag, cycleName: cycle.name }, item.assetId);
    }
  }

  const refreshed = await prisma.auditItem.findMany({
    where: { auditCycleId: cycle.id },
    include: { asset: { select: { tag: true, name: true, discrepancyCount: true } } },
  });
  const { summary, source } = await summarizeAudit(
    cycle.name,
    cycle.scope,
    refreshed.map((i) => ({
      assetTag: i.asset.tag,
      assetName: i.asset.name,
      finding: i.finding,
      discrepancyCount: i.asset.discrepancyCount,
    }))
  );

  const closed = await prisma.auditCycle.update({
    where: { id: cycle.id },
    data: { status: "CLOSED", aiSummary: summary },
  });
  await logActivity(user.id, `Closed audit cycle "${cycle.name}"`);
  return NextResponse.json({ cycle: closed, summarySource: source });
}
