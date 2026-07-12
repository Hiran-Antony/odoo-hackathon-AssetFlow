import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const booking = await prisma.booking.findUnique({
    where: { id: params.id },
    include: { asset: { select: { tag: true } } },
  });
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  const canCancel = booking.userId === user.id || ["ADMIN", "ASSET_MANAGER"].includes(user.role);
  if (!canCancel) return NextResponse.json({ error: "You can only cancel your own bookings" }, { status: 403 });

  await prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });
  await logActivity(user.id, `Cancelled booking of ${booking.asset.tag}`, booking.assetId);
  return NextResponse.json({ ok: true });
}
