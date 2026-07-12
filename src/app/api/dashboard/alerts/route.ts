import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const overdue = await prisma.allocation.findMany({
    where: { status: "ACTIVE", expectedReturn: { lt: new Date() } },
    include: {
      asset: { select: { tag: true, name: true } },
      user: { select: { name: true } },
    },
    orderBy: { expectedReturn: "asc" },
  });

  const pendingTransfers = await prisma.transferRequest.findMany({
    where: { status: "PENDING" },
    include: { asset: { select: { tag: true, name: true } } },
  });
  const pendingMaintenance = await prisma.maintenanceRequest.findMany({
    where: { status: "PENDING" },
    include: { asset: { select: { tag: true, name: true } } },
  });

  return NextResponse.json({
    overdue: overdue.map((o) => ({
      id: o.id,
      asset: `${o.asset.tag} — ${o.asset.name}`,
      holder: o.user.name,
      expectedReturn: o.expectedReturn,
      overdueDays: Math.floor((Date.now() - o.expectedReturn!.getTime()) / 86400000),
    })),
    pendingApprovals: [
      ...pendingTransfers.map((t) => ({ id: t.id, kind: "TRANSFER" as const, label: `Transfer request for ${t.asset.tag} — ${t.asset.name}` })),
      ...pendingMaintenance.map((m) => ({ id: m.id, kind: "MAINTENANCE" as const, label: `Maintenance (${m.priority}) for ${m.asset.tag} — ${m.asset.name}` })),
    ],
  });
}
