import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUser, isErrorResponse } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const { searchParams } = new URL(req.url);
  const assetId = searchParams.get('assetId');
  const startTime = searchParams.get('startTime');
  const endTime = searchParams.get('endTime');

  if (!assetId || !startTime || !endTime) {
    return NextResponse.json({ error: 'assetId, startTime, endTime required' }, { status: 400 });
  }

  const start = new Date(startTime);
  const end = new Date(endTime);

  const overlapping = await prisma.booking.findMany({
    where: {
      assetId,
      status: { in: ['UPCOMING', 'ONGOING'] },
      startTime: { lt: end },
      endTime: { gt: start },
    },
    include: { user: { select: { name: true } } },
  });

  if (overlapping.length === 0) {
    return NextResponse.json({ conflicts: [], available: true });
  }

  // Find next available slot
  const allBookings = await prisma.booking.findMany({
    where: { assetId, status: { in: ['UPCOMING', 'ONGOING'] }, endTime: { gt: start } },
    orderBy: { endTime: 'asc' },
  });

  let nextStart = end;
  for (const b of allBookings) {
    if (new Date(b.startTime) >= nextStart) break;
    nextStart = new Date(b.endTime);
  }
  const duration = end.getTime() - start.getTime();
  const nextEnd = new Date(nextStart.getTime() + duration);

  return NextResponse.json({
    conflicts: overlapping.map(b => ({
      bookedBy: b.user.name,
      startTime: b.startTime.toISOString(),
      endTime: b.endTime.toISOString(),
    })),
    nextAvailable: { start: nextStart.toISOString(), end: nextEnd.toISOString() },
  });
}
