import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = getSessionUser();
  if (!session) return NextResponse.json({ user: null }, { status: 401 });
  // refresh role from DB so promotions take effect without re-login
  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: { id: true, name: true, email: true, role: true, departmentId: true, organizationId: true },
  });
  return NextResponse.json({ user });
}
