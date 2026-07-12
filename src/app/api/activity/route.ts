import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  // Employees see their own actions; managers/admins see org-wide —
  // always scoped to the caller's organization (tenant isolation).
  const where = ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"].includes(user.role)
    ? { user: { organizationId: user.organizationId } }
    : { userId: user.id };
  const logs = await prisma.activityLog.findMany({
    where,
    include: {
      user: { select: { name: true } },
      asset: { select: { tag: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ logs });
}
