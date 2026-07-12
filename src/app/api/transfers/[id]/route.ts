import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify, promoteNextQueuedTransfer } from "@/lib/services";
import { appendLedgerEntry } from "@/lib/ledger";

const APPROVER_ROLES = ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"];

const schema = z.object({
  action: z.enum(["APPROVE", "REJECT", "COUNTER", "ACCEPT_COUNTER", "REJECT_COUNTER"]),
  counterDate: z.string().optional(),
  notes: z.string().optional(),
});

// Negotiation Engine: PENDING → (APPROVE|REJECT) or COUNTER → (ACCEPT_COUNTER|REJECT_COUNTER).
// Resolving the active request promotes the next QUEUED one automatically.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  const { action, counterDate, notes } = parsed.data;

  const transfer = await prisma.transferRequest.findUnique({
    where: { id: params.id },
    include: { asset: true },
  });
  if (!transfer) return NextResponse.json({ error: "Transfer not found" }, { status: 404 });

  const isHolder = user.id === transfer.fromUserId;
  const isRequester = user.id === transfer.toUserId;
  const isApprover = APPROVER_ROLES.includes(user.role);

  const names = await prisma.user.findMany({
    where: { id: { in: [transfer.fromUserId, transfer.toUserId] } },
    select: { id: true, name: true },
  });
  const byId = Object.fromEntries(names.map((n) => [n.id, n.name]));

  if (["APPROVE", "REJECT", "COUNTER"].includes(action)) {
    if (transfer.status !== "PENDING") return NextResponse.json({ error: "Transfer is not pending" }, { status: 400 });
    if (!isHolder && !isApprover) return NextResponse.json({ error: "Only the asset holder or an approver can act on this request" }, { status: 403 });
  } else {
    if (transfer.status !== "COUNTERED") return NextResponse.json({ error: "No active counter-offer" }, { status: 400 });
    if (!isRequester && !isApprover) return NextResponse.json({ error: "Only the requester or an approver can respond to a counter-offer" }, { status: 403 });
  }

  if (action === "COUNTER") {
    if (!counterDate) return NextResponse.json({ error: "counterDate required" }, { status: 400 });
    await prisma.transferRequest.update({
      where: { id: transfer.id },
      data: { status: "COUNTERED", counterDate: new Date(counterDate), notes: notes ?? null, lastActionAt: new Date() },
    });
    await notify(transfer.toUserId, "Counter-offer received", `${byId[transfer.fromUserId]} proposed a different handover date for ${transfer.asset.tag}.`, "TRANSFER");
    await logActivity(user.id, `Countered transfer of ${transfer.asset.tag} with a new date`, transfer.assetId);
    return NextResponse.json({ ok: true, status: "COUNTERED" });
  }

  if (action === "REJECT" || action === "REJECT_COUNTER") {
    await prisma.transferRequest.update({
      where: { id: transfer.id },
      data: { status: "REJECTED", approvedBy: user.id, resolvedAt: new Date(), lastActionAt: new Date() },
    });
    await notify(transfer.toUserId, "Transfer rejected", `Your request for ${transfer.asset.tag} was rejected.`, "TRANSFER");
    await logActivity(user.id, `Rejected transfer of ${transfer.asset.tag}`, transfer.assetId);
    await promoteNextQueuedTransfer(transfer.assetId);
    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  // APPROVE or ACCEPT_COUNTER: re-allocate the asset
  const activeAlloc = await prisma.allocation.findFirst({ where: { assetId: transfer.assetId, status: "ACTIVE" } });
  await prisma.$transaction([
    ...(activeAlloc
      ? [prisma.allocation.update({ where: { id: activeAlloc.id }, data: { status: 'TRANSFERRED', returnedAt: new Date() } })]
      : []),
    prisma.allocation.create({ data: { assetId: transfer.assetId, userId: transfer.toUserId } }),
    prisma.asset.update({ where: { id: transfer.assetId }, data: { status: 'ALLOCATED' } }),
    prisma.transferRequest.update({
      where: { id: transfer.id },
      data: { status: "APPROVED", approvedBy: user.id, resolvedAt: new Date(), lastActionAt: new Date() },
    }),
  ]);

  // Reject remaining queued requests since the asset was transferred to someone else
  const queuedRequests = await prisma.transferRequest.findMany({
    where: { assetId: transfer.assetId, status: "QUEUED" },
  });
  for (const q of queuedRequests) {
    await prisma.transferRequest.update({ where: { id: q.id }, data: { status: "REJECTED", resolvedAt: new Date(), lastActionAt: new Date() } });
    await notify(q.toUserId, "Transfer request cancelled", `Your queued request for ${transfer.asset.tag} was cancelled — the asset has been transferred to another user.`, "TRANSFER");
  }

  await notify(transfer.toUserId, "Transfer approved", `${transfer.asset.tag} (${transfer.asset.name}) is now in your custody.`, "TRANSFER");
  await notify(transfer.fromUserId, "Asset transferred", `${transfer.asset.tag} has been transferred to ${byId[transfer.toUserId]}.`, "TRANSFER");
  await logActivity(user.id, `Approved transfer of ${transfer.asset.tag}: ${byId[transfer.fromUserId]} → ${byId[transfer.toUserId]}`, transfer.assetId);
  await appendLedgerEntry("TRANSFERRED", user.id, { assetTag: transfer.asset.tag, fromUserId: transfer.fromUserId, fromUserName: byId[transfer.fromUserId], toUserId: transfer.toUserId, toUserName: byId[transfer.toUserId], viaCounterOffer: action === "ACCEPT_COUNTER" }, transfer.assetId);

  return NextResponse.json({ ok: true, status: "APPROVED" });
}
