import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";
import { appendLedgerEntry } from "@/lib/ledger";

const schema = z.object({ conditionIn: z.string().optional() });

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER"]);
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  const conditionIn = parsed.success ? parsed.data.conditionIn : undefined;

  const allocation = await prisma.allocation.findUnique({
    where: { id: params.id },
    include: { asset: true, user: { select: { name: true } } },
  });
  if (!allocation) return NextResponse.json({ error: "Allocation not found" }, { status: 404 });
  if (allocation.status !== "ACTIVE") {
    return NextResponse.json({ error: "Allocation is not active" }, { status: 400 });
  }

  await prisma.$transaction([
    prisma.allocation.update({
      where: { id: allocation.id },
      data: { status: "RETURNED", returnedAt: new Date(), conditionIn },
    }),
    prisma.asset.update({
      where: { id: allocation.assetId },
      data: { status: "AVAILABLE", ...(conditionIn ? { condition: conditionIn } : {}) },
    }),
  ]);

  await logActivity(user.id, `${allocation.asset.tag} returned by ${allocation.user.name}`, allocation.assetId);
  await appendLedgerEntry("RETURNED", user.id, { assetTag: allocation.asset.tag, returnedBy: allocation.user.name, conditionIn: conditionIn ?? null }, allocation.assetId);

  // If this return satisfies an open offboarding recall item, check it off —
  // and auto-complete the case once every asset is back.
  const openItem = await prisma.offboardingItem.findFirst({
    where: { assetId: allocation.assetId, status: "PENDING", case: { userId: allocation.userId, status: "ACTIVE" } },
    include: { case: { include: { items: true } } },
  });
  if (openItem) {
    await prisma.offboardingItem.update({ where: { id: openItem.id }, data: { status: "RETURNED", resolvedAt: new Date() } });
    const remaining = openItem.case.items.filter((i) => i.id !== openItem.id && i.status === "PENDING").length;
    if (remaining === 0) {
      await prisma.offboardingCase.update({ where: { id: openItem.case.id }, data: { status: "COMPLETED", completedAt: new Date() } });
      await notify(openItem.case.initiatedByUserId, "Offboarding complete", `All assets from ${allocation.user.name} have been recovered.`, "OFFBOARDING");
    }
  }

  return NextResponse.json({ ok: true });
}
