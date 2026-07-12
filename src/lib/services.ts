import { prisma } from "./prisma";

export async function logActivity(
  userId: string,
  action: string,
  assetId?: string | null,
  details?: unknown
) {
  await prisma.activityLog.create({
    data: {
      userId,
      action,
      assetId: assetId ?? undefined,
      details: details ? JSON.stringify(details) : undefined,
    },
  });
}

export async function notify(userId: string, title: string, message: string, type: string) {
  await prisma.notification.create({ data: { userId, title, message, type } });
}

/** Next asset tag in AF-0001 sequence, scoped to one organization. */
export async function nextAssetTag(organizationId: string): Promise<string> {
  const last = await prisma.asset.findFirst({ where: { organizationId }, orderBy: { tag: "desc" }, select: { tag: true } });
  const n = last ? parseInt(last.tag.replace("AF-", ""), 10) + 1 : 1;
  return `AF-${String(n).padStart(4, "0")}`;
}

/**
 * When a PENDING/COUNTERED transfer request resolves, promote the next QUEUED
 * request for the same asset to PENDING and shift everyone else's position up.
 */
export async function promoteNextQueuedTransfer(assetId: string) {
  const next = await prisma.transferRequest.findFirst({
    where: { assetId, status: "QUEUED" },
    orderBy: { queuePosition: "asc" },
  });
  if (!next) return;

  await prisma.transferRequest.update({
    where: { id: next.id },
    data: { status: "PENDING", queuePosition: null, lastActionAt: new Date(), escalationLevel: 0 },
  });

  const rest = await prisma.transferRequest.findMany({
    where: { assetId, status: "QUEUED" },
    orderBy: { queuePosition: "asc" },
  });
  await Promise.all(
    rest.map((r, i) => prisma.transferRequest.update({ where: { id: r.id }, data: { queuePosition: i + 1 } }))
  );

  const asset = await prisma.asset.findUnique({ where: { id: assetId }, select: { tag: true, name: true } });
  await notify(next.toUserId, "You're up — transfer request active", `Your queued request for ${asset?.tag} (${asset?.name}) is now pending approval.`, "TRANSFER");
}
