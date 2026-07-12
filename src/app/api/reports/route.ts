import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const assets = await prisma.asset.findMany({
    where: { organizationId: user.organizationId },
    include: { category: { select: { name: true } }, department: { select: { name: true } } },
  });

  const statusDonut = Object.entries(
    assets.reduce<Record<string, number>>((acc, a) => {
      acc[a.status] = (acc[a.status] ?? 0) + 1;
      return acc;
    }, {})
  ).map(([name, value]) => ({ name, value }));

  const maintenance = await prisma.maintenanceRequest.findMany({
    where: { asset: { organizationId: user.organizationId } },
    include: { asset: { include: { category: { select: { name: true } } } } },
  });
  const maintByCategory = Object.entries(
    maintenance.reduce<Record<string, number>>((acc, m) => {
      const c = m.asset.category.name;
      acc[c] = (acc[c] ?? 0) + 1;
      return acc;
    }, {})
  ).map(([name, value]) => ({ name, value }));

  const deptAllocation = Object.entries(
    assets.reduce<Record<string, number>>((acc, a) => {
      const d = a.department?.name ?? "Unassigned";
      acc[d] = (acc[d] ?? 0) + 1;
      return acc;
    }, {})
  ).map(([name, value]) => ({ name, value }));

  // last-30-day allocation activity trend
  const since = new Date(Date.now() - 30 * 86400000);
  const recentAllocs = await prisma.allocation.findMany({
    where: { createdAt: { gte: since }, asset: { organizationId: user.organizationId } },
    select: { createdAt: true },
  });
  const trendMap = new Map<string, number>();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    trendMap.set(d.toISOString().slice(0, 10), 0);
  }
  for (const a of recentAllocs) {
    const k = a.createdAt.toISOString().slice(0, 10);
    if (trendMap.has(k)) trendMap.set(k, (trendMap.get(k) ?? 0) + 1);
  }
  const allocationTrend = Array.from(trendMap.entries()).map(([date, count]) => ({
    date: date.slice(5),
    count,
  }));

  // retirement candidates: repeat audit discrepancies
  const retirementCandidates = assets
    .filter((a) => a.discrepancyCount >= 2 && !["RETIRED", "DISPOSED"].includes(a.status))
    .map((a) => ({ id: a.id, tag: a.tag, name: a.name, discrepancyCount: a.discrepancyCount, status: a.status }));

  const totalValue = assets.reduce((s, a) => s + (a.acquisitionCost ?? 0), 0);

  return NextResponse.json({
    statusDonut,
    maintByCategory,
    deptAllocation,
    allocationTrend,
    retirementCandidates,
    totals: { assets: assets.length, value: totalValue },
  });
}
