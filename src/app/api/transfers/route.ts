import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";
import { checkTransferEscalation, escalationLabel, msUntilNextEscalation } from "@/lib/escalation";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const transfers = await prisma.transferRequest.findMany({
    where: { asset: { organizationId: user.organizationId } },
    include: { asset: { select: { id: true, tag: true, name: true, status: true } } },
    orderBy: [{ status: "asc" }, { queuePosition: "asc" }, { createdAt: "desc" }],
  });

  // lazily recompute escalation for any PENDING request (no scheduler needed for a demo)
  const levels = await Promise.all(
    transfers.map((t) => (t.status === "PENDING" ? checkTransferEscalation(t) : Promise.resolve(t.escalationLevel)))
  );

  const userIds = Array.from(new Set(transfers.flatMap((t) => [t.fromUserId, t.toUserId])));
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
  const byId = Object.fromEntries(users.map((u) => [u.id, u.name]));

  return NextResponse.json({
    transfers: transfers.map((t, i) => ({
      ...t,
      escalationLevel: levels[i],
      escalationLabel: escalationLabel(levels[i]),
      msUntilNextEscalation: t.status === "PENDING" ? msUntilNextEscalation(t.lastActionAt, levels[i]) : null,
      fromUserName: byId[t.fromUserId],
      toUserName: byId[t.toUserId],
    })),
  });
}

const createSchema = z.object({
  assetId: z.string(),
  toUserId: z.string().optional(),
  notes: z.string().optional(),
  proposedDate: z.string().optional(),
});

// Request transfer of an allocated asset. If a request is already active
// (PENDING/COUNTERED) for this asset, the new one auto-queues behind it.
export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid transfer data" }, { status: 400 });
  const { assetId, notes, proposedDate } = parsed.data;
  const toUserId = parsed.data.toUserId ?? user.id;

  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: { allocations: { where: { status: 'ACTIVE' }, include: { user: { select: { id: true, name: true } } } } },
  });
  if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  const holder = asset.allocations[0];
  if (!holder) return NextResponse.json({ error: 'Asset has no active holder — allocate directly' }, { status: 400 });
  if (holder.userId === toUserId) return NextResponse.json({ error: 'Requester already holds this asset' }, { status: 400 });

  const existingFromRequester = await prisma.transferRequest.findFirst({
    where: { assetId, toUserId, status: { in: ["PENDING", "COUNTERED", "QUEUED"] } },
  });
  if (existingFromRequester) return NextResponse.json({ error: "You already have an active request for this asset" }, { status: 409 });

  const activeCount = await prisma.transferRequest.count({
    where: { assetId, status: { in: ["PENDING", "COUNTERED", "QUEUED"] } },
  });

  const transfer = await prisma.transferRequest.create({
    data: {
      assetId,
      fromUserId: holder.userId,
      toUserId,
      proposedDate: proposedDate ? new Date(proposedDate) : null,
      notes: notes ?? null,
      status: activeCount === 0 ? "PENDING" : "QUEUED",
      queuePosition: activeCount === 0 ? null : activeCount + 1,
    },
  });

  const toUser = await prisma.user.findUnique({ where: { id: toUserId }, select: { name: true } });
  if (activeCount === 0) {
    await logActivity(user.id, `Requested transfer of ${asset.tag} from ${holder.user.name} to ${toUser?.name}`, asset.id);
    await notify(holder.userId, "Transfer requested", `${toUser?.name} has requested ${asset.tag} (${asset.name}) currently in your custody.`, "TRANSFER");
  } else {
    const pos = activeCount + 1;
    await logActivity(user.id, `Queued behind ${activeCount} request(s) for ${asset.tag} (position ${pos})`, asset.id);
    await notify(toUserId, "Queued for asset", `Your request for ${asset.tag} (${asset.name}) is queued at position ${pos} — you'll be notified when it's your turn.`, "TRANSFER");
  }
  return NextResponse.json({ transfer, isQueued: activeCount > 0, queuePosition: activeCount === 0 ? null : activeCount + 1 }, { status: 201 });
}
