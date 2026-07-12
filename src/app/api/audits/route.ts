import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  // AuditCycle has no organizationId column — scope via its items' assets.
  const cycles = await prisma.auditCycle.findMany({
    where: { items: { some: { asset: { organizationId: user.organizationId } } } },
    include: { items: { include: { asset: { select: { id: true, tag: true, name: true, status: true, discrepancyCount: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ cycles });
}

const createSchema = z.object({
  name: z.string().min(2),
  scope: z.string().min(2),
  startDate: z.string(),
  endDate: z.string(),
  auditorIds: z.array(z.string()).default([]),
  assetIds: z.array(z.string()).min(1),
});

export async function POST(req: NextRequest) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER"]);
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data;

  const cycle = await prisma.auditCycle.create({
    data: {
      name: d.name,
      scope: d.scope,
      startDate: new Date(d.startDate),
      endDate: new Date(d.endDate),
      auditorIds: JSON.stringify(d.auditorIds),
      items: { create: d.assetIds.map((assetId) => ({ assetId })) },
    },
    include: { items: true },
  });
  await logActivity(user.id, `Created audit cycle "${cycle.name}" (${cycle.items.length} assets)`);
  return NextResponse.json({ cycle }, { status: 201 });
}
