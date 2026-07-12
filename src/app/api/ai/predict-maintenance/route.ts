import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { predictMaintenance } from "@/lib/aiService";

// POST: Run predictive maintenance analysis on all assets
export async function POST() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  // Aggregate asset data with age and repair counts
  const assets = await prisma.asset.findMany({
    include: {
      category: { select: { name: true } },
      maintenanceRequests: {
        where: {
          createdAt: { gte: new Date(Date.now() - 365 * 86400000) }, // last 12 months
        },
        select: { id: true },
      },
    },
  });

  const assetData = assets.map((a) => {
    const ageMs = Date.now() - new Date(a.createdAt).getTime();
    const ageMonths = Math.floor(ageMs / (30 * 86400000));
    return {
      id: a.id,
      name: a.name,
      category: a.category.name,
      status: a.status,
      age_months: ageMonths,
      repair_count: a.maintenanceRequests.length,
    };
  });

  const result = await predictMaintenance(assetData);

  // Upsert alerts into DB (skip already-existing undismissed alerts for same asset+type)
  for (const alert of result.alerts) {
    const existing = await prisma.maintenanceAlert.findFirst({
      where: {
        assetId: alert.asset_id,
        alertType: alert.alert_type,
        dismissedAt: null,
      },
    });
    if (!existing) {
      await prisma.maintenanceAlert.create({
        data: {
          assetId: alert.asset_id,
          alertType: alert.alert_type,
          priority: alert.priority,
          recommendation: alert.recommendation,
          actionByDate: alert.action_by_date,
          modelUsed: result.source === "ai" ? "groq" : "heuristic",
        },
      }).catch(() => {
        // Skip if asset_id doesn't exist (AI hallucinated an id)
      });
    }
  }

  return NextResponse.json({
    alerts: result.alerts,
    summary: result.summary,
    source: result.source,
  });
}

// GET: Fetch active (undismissed) maintenance alerts
export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const alerts = await prisma.maintenanceAlert.findMany({
    where: { dismissedAt: null },
    include: {
      asset: { select: { id: true, tag: true, name: true } },
    },
    orderBy: [
      { priority: "asc" }, // High first (alphabetical: H < L < M, so we sort custom below)
      { createdAt: "desc" },
    ],
    take: 20,
  });

  // Custom sort: High → Medium → Low
  const priorityOrder: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
  const sorted = alerts.sort(
    (a, b) => (priorityOrder[a.priority] ?? 2) - (priorityOrder[b.priority] ?? 2)
  );

  return NextResponse.json({ alerts: sorted });
}
