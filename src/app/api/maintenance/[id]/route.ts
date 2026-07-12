import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";
import { appendLedgerEntry } from "@/lib/ledger";

const schema = z.object({
  action: z.enum(["approve", "reject", "assign", "start", "resolve"]),
  technicianId: z.string().optional(),
});

// Maintenance state machine. Approve → asset UNDER_MAINTENANCE; Resolve → asset AVAILABLE.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER"]);
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid action" }, { status: 400 });

  const request = await prisma.maintenanceRequest.findUnique({
    where: { id: params.id },
    include: { asset: true },
  });
  if (!request) return NextResponse.json({ error: "Request not found" }, { status: 404 });

  const { action, technicianId } = parsed.data;
  const transitions: Record<string, { from: string[]; to: string }> = {
    approve: { from: ["PENDING"], to: "APPROVED" },
    reject: { from: ["PENDING"], to: "REJECTED" },
    assign: { from: ["APPROVED"], to: "APPROVED" },
    start: { from: ["APPROVED"], to: "IN_PROGRESS" },
    resolve: { from: ["IN_PROGRESS", "APPROVED"], to: "RESOLVED" },
  };
  const t = transitions[action];
  if (!t.from.includes(request.status)) {
    return NextResponse.json({ error: `Cannot ${action} a ${request.status} request` }, { status: 400 });
  }

  const ops = [
    prisma.maintenanceRequest.update({
      where: { id: request.id },
      data: {
        status: t.to,
        lastActionAt: new Date(),
        escalationLevel: 0,
        ...(technicianId ? { technicianId } : {}),
        ...(action === "resolve" ? { resolvedAt: new Date() } : {}),
      },
    }),
  ];
  if (action === "approve") {
    ops.push(prisma.asset.update({ where: { id: request.assetId }, data: { status: "UNDER_MAINTENANCE" } }) as never);
  }
  if (action === "resolve") {
    ops.push(prisma.asset.update({ where: { id: request.assetId }, data: { status: "AVAILABLE", condition: "Good" } }) as never);
  }
  await prisma.$transaction(ops);

  const verbs: Record<string, string> = {
    approve: "approved", reject: "rejected", assign: "assigned a technician to", start: "started work on", resolve: "resolved",
  };
  await logActivity(user.id, `Maintenance ${verbs[action]} for ${request.asset.tag}`, request.assetId);
  await notify(request.userId, `Maintenance ${verbs[action]}`, `Your request for ${request.asset.tag} was ${verbs[action]}.`, "MAINTENANCE");
  if (action === "approve") {
    await appendLedgerEntry("MAINTENANCE_APPROVED", user.id, { assetTag: request.asset.tag, issue: request.issue }, request.assetId);
  } else if (action === "resolve") {
    await appendLedgerEntry("MAINTENANCE_RESOLVED", user.id, { assetTag: request.asset.tag }, request.assetId);
  }
  return NextResponse.json({ ok: true, status: t.to });
}
