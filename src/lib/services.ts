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

/** Next asset tag in AF-0001 sequence. */
export async function nextAssetTag(): Promise<string> {
  const last = await prisma.asset.findFirst({ orderBy: { tag: "desc" }, select: { tag: true } });
  const n = last ? parseInt(last.tag.replace("AF-", ""), 10) + 1 : 1;
  return `AF-${String(n).padStart(4, "0")}`;
}
