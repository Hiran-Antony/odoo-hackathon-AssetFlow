import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { AUDIT_FINDINGS } from "@/lib/constants";
import { appendLedgerEntry } from "@/lib/ledger";

const schema = z.object({ finding: z.enum(AUDIT_FINDINGS), notes: z.string().optional() });

export async function PATCH(req: NextRequest, { params }: { params: { id: string; itemId: string } }) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "finding must be VERIFIED, MISSING or DAMAGED" }, { status: 400 });

  const cycle = await prisma.auditCycle.findUnique({ where: { id: params.id } });
  if (!cycle) return NextResponse.json({ error: "Audit cycle not found" }, { status: 404 });
  if (cycle.status === "CLOSED") return NextResponse.json({ error: "Audit cycle is closed" }, { status: 400 });

  const auditorIds: string[] = cycle.auditorIds ? JSON.parse(cycle.auditorIds) : [];
  const canMark = auditorIds.includes(user.id) || ["ADMIN", "ASSET_MANAGER"].includes(user.role);
  if (!canMark) return NextResponse.json({ error: "You are not an auditor on this cycle" }, { status: 403 });

  const item = await prisma.auditItem.update({
    where: { id: params.itemId },
    data: { finding: parsed.data.finding, notes: parsed.data.notes },
    include: { asset: { select: { tag: true } } },
  });
  if (cycle.status === "OPEN") {
    await prisma.auditCycle.update({ where: { id: cycle.id }, data: { status: "IN_PROGRESS" } });
  }
  await appendLedgerEntry("AUDIT_FINDING", user.id, { assetTag: item.asset.tag, cycleName: cycle.name, finding: parsed.data.finding }, item.assetId);
  return NextResponse.json({ item });
}
