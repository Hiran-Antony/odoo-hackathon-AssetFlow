import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const transfers = await prisma.transferRequest.findMany({
    include: { asset: { select: { id: true, tag: true, name: true, status: true } } },
    orderBy: { createdAt: "desc" },
  });
  const userIds = Array.from(new Set(transfers.flatMap((t) => [t.fromUserId, t.toUserId])));
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
  const byId = Object.fromEntries(users.map((u) => [u.id, u.name]));
  return NextResponse.json({
    transfers: transfers.map((t) => ({ ...t, fromUserName: byId[t.fromUserId], toUserName: byId[t.toUserId] })),
  });
}

const createSchema = z.object({ assetId: z.string(), toUserId: z.string().optional() });

// Request transfer of an allocated asset (to me, or to a named user).
export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid transfer data" }, { status: 400 });
  const { assetId } = parsed.data;
  const toUserId = parsed.data.toUserId ?? user.id;

  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: { allocations: { where: { status: "ACTIVE" }, include: { user: { select: { id: true, name: true } } } } },
  });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  const holder = asset.allocations[0];
  if (!holder) return NextResponse.json({ error: "Asset has no active holder — allocate directly" }, { status: 400 });
  if (holder.userId === toUserId) return NextResponse.json({ error: "Requester already holds this asset" }, { status: 400 });

  const existing = await prisma.transferRequest.findFirst({
    where: { assetId, toUserId, status: "PENDING" },
  });
  if (existing) return NextResponse.json({ error: "A pending transfer request already exists" }, { status: 409 });

  const transfer = await prisma.transferRequest.create({
    data: { assetId, fromUserId: holder.userId, toUserId },
  });

  const toUser = await prisma.user.findUnique({ where: { id: toUserId }, select: { name: true } });
  await logActivity(user.id, `Requested transfer of ${asset.tag} from ${holder.user.name} to ${toUser?.name}`, asset.id);
  await notify(holder.userId, "Transfer requested", `${toUser?.name} has requested ${asset.tag} (${asset.name}) currently in your custody.`, "TRANSFER");
  return NextResponse.json({ transfer }, { status: 201 });
}
