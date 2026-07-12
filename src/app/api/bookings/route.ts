import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const assetId = req.nextUrl.searchParams.get("assetId");
  const bookings = await prisma.booking.findMany({
    where: {
      ...(assetId ? { assetId } : {}),
      status: { notIn: ["CANCELLED"] },
      asset: { organizationId: user.organizationId },
    },
    include: {
      asset: { select: { id: true, tag: true, name: true } },
      user: { select: { id: true, name: true } },
    },
    orderBy: { startTime: "asc" },
  });
  return NextResponse.json({ bookings });
}

const createSchema = z.object({
  assetId: z.string(),
  startTime: z.string(),
  endTime: z.string(),
});

async function findConflicts(assetId: string, start: Date, end: Date) {
  return prisma.booking.findMany({
    where: {
      assetId,
      status: { notIn: ["CANCELLED", "COMPLETED"] },
      startTime: { lt: end },
      endTime: { gt: start },
    },
    include: { user: { select: { name: true } } },
    orderBy: { startTime: "asc" },
  });
}

/** Earliest slot of the requested duration at/after the requested start. */
async function nextAvailableSlot(assetId: string, start: Date, durationMs: number) {
  const horizon = new Date(start.getTime() + 14 * 86400000);
  const bookings = await prisma.booking.findMany({
    where: {
      assetId,
      status: { notIn: ["CANCELLED", "COMPLETED"] },
      endTime: { gt: start },
      startTime: { lt: horizon },
    },
    orderBy: { startTime: "asc" },
  });
  let cursor = start;
  for (const b of bookings) {
    if (b.startTime.getTime() - cursor.getTime() >= durationMs) break;
    if (b.endTime > cursor) cursor = b.endTime;
  }
  return { start: cursor, end: new Date(cursor.getTime() + durationMs) };
}

export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid booking data" }, { status: 400 });

  const start = new Date(parsed.data.startTime);
  const end = new Date(parsed.data.endTime);
  if (!(start < end)) return NextResponse.json({ error: "End time must be after start time" }, { status: 400 });

  const asset = await prisma.asset.findUnique({ where: { id: parsed.data.assetId } });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  if (!asset.isBookable) return NextResponse.json({ error: "Asset is not bookable" }, { status: 400 });

  const conflicts = await findConflicts(asset.id, start, end);
  if (conflicts.length > 0) {
    const next = await nextAvailableSlot(asset.id, start, end.getTime() - start.getTime());
    return NextResponse.json(
      {
        error: "Time slot conflicts",
        conflicts: conflicts.map((c) => ({ bookedBy: c.user.name, startTime: c.startTime, endTime: c.endTime })),
        nextAvailable: next,
      },
      { status: 409 }
    );
  }

  const booking = await prisma.booking.create({
    data: { assetId: asset.id, userId: user.id, startTime: start, endTime: end },
  });
  await logActivity(user.id, `Booked ${asset.tag} (${asset.name}) ${start.toLocaleString()} – ${end.toLocaleTimeString()}`, asset.id);
  return NextResponse.json({ booking }, { status: 201 });
}
