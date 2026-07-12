import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { computeTrustScores } from "@/lib/trustScore";

export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const includeTrust = req.nextUrl.searchParams.get("trust") === "true";

  const employees = await prisma.user.findMany({
    where: { organizationId: user.organizationId },
    select: {
      id: true, name: true, email: true, role: true, status: true,
      department: { select: { id: true, name: true } },
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });

  if (!includeTrust) return NextResponse.json({ employees });

  const scores = await computeTrustScores(employees.map((e) => e.id));
  return NextResponse.json({
    employees: employees.map((e) => ({ ...e, trustScore: scores.get(e.id) ?? null })),
  });
}
