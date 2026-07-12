import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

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
  return NextResponse.json({ ok: true });
}
