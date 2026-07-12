import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

const itemSchema = z.object({ assetId: z.string(), startTime: z.string(), endTime: z.string() });
const createSchema = z.object({ name: z.string().min(2), items: z.array(itemSchema).min(2) });

async function findConflicts(assetId: string, start: Date, end: Date) {
  return prisma.booking.findMany({
    where: { assetId, status: { notIn: ["CANCELLED", "COMPLETED"] }, startTime: { lt: end }, endTime: { gt: start } },
    include: { user: { select: { name: true } } },
    orderBy: { startTime: "asc" },
  });
}

async function nextAvailableSlot(assetId: string, start: Date, durationMs: number) {
  const horizon = new Date(start.getTime() + 14 * 86400000);
  const bookings = await prisma.booking.findMany({
    where: { assetId, status: { notIn: ["CANCELLED", "COMPLETED"] }, endTime: { gt: start }, startTime: { lt: horizon } },
    orderBy: { startTime: "asc" },
  });
  let cursor = start;
  for (const b of bookings) {
    if (b.startTime.getTime() - cursor.getTime() >= durationMs) break;
    if (b.endTime > cursor) cursor = b.endTime;
  }
  return { start: cursor, end: new Date(cursor.getTime() + durationMs) };
}

// Book multiple bookable resources together, atomically — all succeed or none do.
export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { name, items } = parsed.data;

  const assetIds = items.map((i) => i.assetId);
  const assets = await prisma.asset.findMany({ where: { id: { in: assetIds } } });
  const assetById = Object.fromEntries(assets.map((a) => [a.id, a]));

  const perItemConflicts: Record<string, unknown> = {};
  for (const item of items) {
    const asset = assetById[item.assetId];
    if (!asset) {
      perItemConflicts[item.assetId] = { error: "Asset not found" };
      continue;
    }
    if (!asset.isBookable) {
      perItemConflicts[item.assetId] = { error: `${asset.tag} is not bookable` };
      continue;
    }
    const start = new Date(item.startTime);
    const end = new Date(item.endTime);
    if (!(start < end)) {
      perItemConflicts[item.assetId] = { error: "End time must be after start time" };
      continue;
    }
    const conflicts = await findConflicts(asset.id, start, end);
    if (conflicts.length > 0) {
      const nextAvailable = await nextAvailableSlot(asset.id, start, end.getTime() - start.getTime());
      perItemConflicts[item.assetId] = {
        assetTag: asset.tag,
        assetName: asset.name,
        conflicts: conflicts.map((c) => ({ bookedBy: c.user.name, startTime: c.startTime, endTime: c.endTime })),
        nextAvailable,
      };
    }
  }

  if (Object.keys(perItemConflicts).length > 0) {
    return NextResponse.json({ error: "One or more resources are unavailable — bundle not booked", conflicts: perItemConflicts }, { status: 409 });
  }

  const bundle = await prisma.bookingBundle.create({
    data: {
      name,
      userId: user.id,
      bookings: {
        create: items.map((i) => ({
          assetId: i.assetId,
          userId: user.id,
          startTime: new Date(i.startTime),
          endTime: new Date(i.endTime),
        })),
      },
    },
    include: { bookings: { include: { asset: { select: { tag: true, name: true } } } } },
  });

  await logActivity(user.id, `Booked bundle "${name}" — ${items.length} resources`);
  return NextResponse.json({ bundle }, { status: 201 });
}

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const bundles = await prisma.bookingBundle.findMany({
    where: { userId: user.id },
    include: { bookings: { include: { asset: { select: { id: true, tag: true, name: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ bundles });
}
