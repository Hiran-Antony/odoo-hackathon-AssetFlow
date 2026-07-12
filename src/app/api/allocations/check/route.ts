import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { computeTrustScore } from "@/lib/trustScore";

// PREDICTIVE CONFLICT CHECK — called live when the user selects an asset
// and/or a target employee, before submit.
export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const assetId = req.nextUrl.searchParams.get("assetId");
  const targetUserId = req.nextUrl.searchParams.get("employeeId");
  if (!assetId) return NextResponse.json({ error: "assetId required" }, { status: 400 });

  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: {
      department: { select: { name: true } },
      allocations: {
        where: { status: "ACTIVE" },
        include: { user: { select: { id: true, name: true, department: { select: { name: true } } } } },
      },
    },
  });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });

  // RETURN RISK PREDICTION — behavioral signal on the requested holder, independent of asset availability.
  let returnRisk: {
    band: string; score: number; lateReturns: number; totalAllocations: number; lateReturnRate: number;
  } | null = null;
  if (targetUserId) {
    const trust = await computeTrustScore(targetUserId);
    if (trust.totalAllocations > 0) {
      returnRisk = {
        band: trust.band,
        score: trust.score,
        lateReturns: trust.lateReturns,
        totalAllocations: trust.totalAllocations,
        lateReturnRate: trust.lateReturnRate,
      };
    }
  }

  if (asset.status === "AVAILABLE") {
    return NextResponse.json({ available: true, status: asset.status, returnRisk });
  }
  const holder = asset.allocations[0];
  return NextResponse.json({
    available: false,
    status: asset.status,
    returnRisk,
    heldBy: holder
      ? {
          id: holder.user.id,
          name: holder.user.name,
          department: holder.user.department?.name ?? null,
          since: holder.createdAt,
          expectedReturn: holder.expectedReturn,
          overdueDays:
            holder.expectedReturn && holder.expectedReturn < new Date()
              ? Math.floor((Date.now() - holder.expectedReturn.getTime()) / 86400000)
              : 0,
        }
      : null,
  });
}
