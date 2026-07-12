import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";

const schema = z.object({ action: z.enum(["APPROVED", "REJECTED"]) });

// Manager/DeptHead/Admin approves or rejects; approval re-allocates the asset.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"]);
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "action must be APPROVED or REJECTED" }, { status: 400 });

  const transfer = await prisma.transferRequest.findUnique({
    where: { id: params.id },
    include: { asset: true },
  });
  if (!transfer) return NextResponse.json({ error: "Transfer not found" }, { status: 404 });
  if (transfer.status !== "PENDING") return NextResponse.json({ error: "Transfer already resolved" }, { status: 400 });

  if (parsed.data.action === "REJECTED") {
    await prisma.transferRequest.update({
      where: { id: transfer.id },
      data: { status: "REJECTED", approvedBy: user.id, resolvedAt: new Date() },
    });
    await notify(transfer.toUserId, "Transfer rejected", `Your request for ${transfer.asset.tag} was rejected.`, "TRANSFER");
    await logActivity(user.id, `Rejected transfer of ${transfer.asset.tag}`, transfer.assetId);
    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  // APPROVED: close old allocation as TRANSFERRED, open new one
  const activeAlloc = await prisma.allocation.findFirst({
    where: { assetId: transfer.assetId, status: "ACTIVE" },
  });
  await prisma.$transaction([
    ...(activeAlloc
      ? [prisma.allocation.update({ where: { id: activeAlloc.id }, data: { status: "TRANSFERRED", returnedAt: new Date() } })]
      : []),
    prisma.allocation.create({ data: { assetId: transfer.assetId, userId: transfer.toUserId } }),
    prisma.asset.update({ where: { id: transfer.assetId }, data: { status: "ALLOCATED" } }),
    prisma.transferRequest.update({
      where: { id: transfer.id },
      data: { status: "APPROVED", approvedBy: user.id, resolvedAt: new Date() },
    }),
  ]);

  const names = await prisma.user.findMany({
    where: { id: { in: [transfer.fromUserId, transfer.toUserId] } },
    select: { id: true, name: true },
  });
  const byId = Object.fromEntries(names.map((n) => [n.id, n.name]));
  await notify(transfer.toUserId, "Transfer approved", `${transfer.asset.tag} (${transfer.asset.name}) is now in your custody.`, "TRANSFER");
  await notify(transfer.fromUserId, "Asset transferred", `${transfer.asset.tag} has been transferred to ${byId[transfer.toUserId]}.`, "TRANSFER");
  await logActivity(user.id, `Approved transfer of ${transfer.asset.tag}: ${byId[transfer.fromUserId]} → ${byId[transfer.toUserId]}`, transfer.assetId);
  return NextResponse.json({ ok: true, status: "APPROVED" });
}
