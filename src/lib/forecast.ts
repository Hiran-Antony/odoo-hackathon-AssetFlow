import { prisma } from "./prisma";

const DAY_MS = 86400000;
const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Next date (within the next 7 days) that falls on the given day-of-week. */
function nextOccurrence(dow: number, from = new Date()): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  const diff = (dow - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + (diff === 0 ? 7 : diff)); // next week's occurrence, not today
  return d;
}

export type ConflictForecastItem = {
  assetId: string;
  tag: string;
  name: string;
  location: string | null;
  riskLevel: "High" | "Medium";
  reason: string;
  predictedDate: string;
};

/**
 * Heuristic conflict forecast for bookable resources: finds the day-of-week
 * each resource is booked on most often over the last 8 weeks, and — if that
 * pattern is strong enough — predicts its next occurrence will be contested.
 * Pure historical-frequency analysis, no AI call (fast, deterministic, always available).
 */
export async function computeConflictForecast(organizationId: string): Promise<ConflictForecastItem[]> {
  const since = new Date(Date.now() - 56 * DAY_MS); // 8 weeks
  const assets = await prisma.asset.findMany({
    where: { organizationId, isBookable: true, status: { notIn: ["RETIRED", "DISPOSED"] } },
    select: { id: true, tag: true, name: true, location: true },
  });
  if (assets.length === 0) return [];

  const bookings = await prisma.booking.findMany({
    where: {
      assetId: { in: assets.map((a) => a.id) },
      status: { notIn: ["CANCELLED"] },
      startTime: { gte: since },
    },
    select: { assetId: true, startTime: true },
  });

  const byAsset = new Map<string, Date[]>();
  for (const b of bookings) {
    const list = byAsset.get(b.assetId) ?? [];
    list.push(b.startTime);
    byAsset.set(b.assetId, list);
  }

  const results: ConflictForecastItem[] = [];
  for (const asset of assets) {
    const dates = byAsset.get(asset.id) ?? [];
    if (dates.length < 3) continue; // not enough history to trust a pattern

    const dowCounts = new Array(7).fill(0);
    for (const d of dates) dowCounts[d.getDay()]++;
    const peakDow = dowCounts.indexOf(Math.max(...dowCounts));
    const peakCount = dowCounts[peakDow];
    if (peakCount < 3) continue; // no strong recurring pattern

    const weeksObserved = Math.ceil((Date.now() - since.getTime()) / (7 * DAY_MS));
    const frequency = peakCount / weeksObserved; // fraction of weeks booked on that weekday
    const riskLevel: "High" | "Medium" = frequency >= 0.6 ? "High" : "Medium";
    const predicted = nextOccurrence(peakDow);

    results.push({
      assetId: asset.id,
      tag: asset.tag,
      name: asset.name,
      location: asset.location,
      riskLevel,
      reason: `Booked on ${DOW_NAMES[peakDow]} in ${peakCount} of the last ${weeksObserved} weeks — next ${DOW_NAMES[peakDow]} likely contested.`,
      predictedDate: predicted.toISOString(),
    });
  }

  return results.sort((a, b) => (a.riskLevel === b.riskLevel ? 0 : a.riskLevel === "High" ? -1 : 1));
}

export type DemandTrendItem = {
  categoryId: string;
  categoryName: string;
  allocationsLast30: number;
  allocationsPrev30: number;
  growthRate: number; // e.g. 0.5 = +50%
  availableCount: number;
  totalCount: number;
  shortageRisk: boolean;
};

/**
 * Category-level demand trend: compares allocation velocity over the last
 * 30 days against the prior 30, and flags categories trending toward
 * shortage (rising demand + little available slack).
 */
export async function computeDemandTrend(organizationId: string): Promise<DemandTrendItem[]> {
  const now = Date.now();
  const last30Start = new Date(now - 30 * DAY_MS);
  const prev30Start = new Date(now - 60 * DAY_MS);

  const categories = await prisma.assetCategory.findMany({ where: { organizationId }, select: { id: true, name: true } });
  const assets = await prisma.asset.findMany({
    where: { organizationId },
    select: { id: true, categoryId: true, status: true },
  });

  const allocations = await prisma.allocation.findMany({
    where: { createdAt: { gte: prev30Start }, asset: { organizationId } },
    select: { createdAt: true, assetId: true },
  });
  const assetCategoryById = new Map(assets.map((a) => [a.id, a.categoryId]));

  const results: DemandTrendItem[] = categories.map((cat) => {
    const catAssets = assets.filter((a) => a.categoryId === cat.id);
    const availableCount = catAssets.filter((a) => a.status === "AVAILABLE").length;

    let last30 = 0;
    let prev30 = 0;
    for (const a of allocations) {
      if (assetCategoryById.get(a.assetId) !== cat.id) continue;
      if (a.createdAt >= last30Start) last30++;
      else prev30++;
    }
    const growthRate = prev30 > 0 ? (last30 - prev30) / prev30 : last30 > 0 ? 1 : 0;
    const shortageRisk = growthRate >= 0.3 && availableCount <= 1 && catAssets.length > 0;

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      allocationsLast30: last30,
      allocationsPrev30: prev30,
      growthRate,
      availableCount,
      totalCount: catAssets.length,
      shortageRisk,
    };
  });

  return results.sort((a, b) => b.growthRate - a.growthRate);
}
