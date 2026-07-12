import { prisma } from "./prisma";

const CONDITION_RANK: Record<string, number> = {
  "Good": 3,
  "Fair": 2,
  "Needs Repair": 1,
  "Poor": 0,
};

function rank(condition: string | null | undefined): number {
  if (!condition) return 3;
  return CONDITION_RANK[condition] ?? 3;
}

export type TrustScore = {
  userId: string;
  score: number; // 0-100
  totalAllocations: number;
  onTimeReturns: number;
  lateReturns: number;
  lateReturnRate: number; // 0-1
  degradedHandovers: number;
  band: "Excellent" | "Good" | "Fair" | "Risky";
};

/** Computes a 0-100 custody trust score from an employee's allocation history. */
export async function computeTrustScore(userId: string): Promise<TrustScore> {
  const allocations = await prisma.allocation.findMany({
    where: { userId, status: { in: ["RETURNED", "TRANSFERRED"] } },
  });

  const totalAllocations = allocations.length;
  let onTimeReturns = 0;
  let lateReturns = 0;
  let degradedHandovers = 0;

  for (const a of allocations) {
    const returnedAt = a.returnedAt;
    if (a.expectedReturn && returnedAt) {
      if (returnedAt <= a.expectedReturn) onTimeReturns++;
      else lateReturns++;
    } else if (returnedAt) {
      onTimeReturns++; // no deadline set — treat as on time
    }
    if (a.conditionOut && a.conditionIn && rank(a.conditionIn) < rank(a.conditionOut)) {
      degradedHandovers++;
    }
  }

  // also count current overdue active allocations as a penalty signal
  const activeOverdue = await prisma.allocation.count({
    where: { userId, status: "ACTIVE", expectedReturn: { lt: new Date() } },
  });

  const lateReturnRate = totalAllocations > 0 ? lateReturns / totalAllocations : 0;

  let score = 100;
  score -= lateReturnRate * 40; // up to -40 for a fully-late history
  score -= Math.min(degradedHandovers * 8, 24); // up to -24 for condition degradation
  score -= Math.min(activeOverdue * 10, 20); // up to -20 for current overdue items
  score = Math.max(0, Math.min(100, Math.round(score)));

  const band: TrustScore["band"] = score >= 85 ? "Excellent" : score >= 65 ? "Good" : score >= 40 ? "Fair" : "Risky";

  return {
    userId,
    score,
    totalAllocations,
    onTimeReturns,
    lateReturns,
    lateReturnRate,
    degradedHandovers,
    band,
  };
}

export async function computeTrustScores(userIds: string[]): Promise<Map<string, TrustScore>> {
  const map = new Map<string, TrustScore>();
  await Promise.all(
    userIds.map(async (id) => {
      map.set(id, await computeTrustScore(id));
    })
  );
  return map;
}
