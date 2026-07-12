import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const activeCycle = await prisma.auditCycle.findFirst({
    where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
  });

  if (!activeCycle) {
    return NextResponse.json({ assignments: [] });
  }

  const items = await prisma.auditItem.findMany({
    where: {
      auditCycleId: activeCycle.id,
    },
    include: {
      asset: { select: { id: true, tag: true, name: true, location: true } }
    },
    orderBy: { asset: { tag: "asc" } }
  });

  const assignments = items.map(i => ({ ...i, cycleId: activeCycle.id }));

  // Since we use SQLite, auditorIds is a JSON string. We can filter in memory for safety
  let isAssigned = false;
  if (activeCycle.auditorIds) {
    try {
      const ids = JSON.parse(activeCycle.auditorIds);
      if (Array.isArray(ids) && ids.includes(user.id)) isAssigned = true;
    } catch {}
  }
  
  if (!isAssigned) {
    return NextResponse.json({ assignments: [], cycleName: activeCycle.name });
  }

  return NextResponse.json({ assignments, cycleName: activeCycle.name });
}
