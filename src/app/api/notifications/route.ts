import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({
    notifications,
    unread: notifications.filter((n) => !n.read).length,
  });
}

// Mark all read
export async function PATCH() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  await prisma.notification.updateMany({ where: { userId: user.id, read: false }, data: { read: true } });
  return NextResponse.json({ ok: true });
}
