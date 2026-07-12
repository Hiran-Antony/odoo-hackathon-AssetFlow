import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const employees = await prisma.user.findMany({
    select: {
      id: true, name: true, email: true, role: true, status: true,
      department: { select: { id: true, name: true } },
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ employees });
}
