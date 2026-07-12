import { NextResponse } from "next/server";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { computeConflictForecast, computeDemandTrend } from "@/lib/forecast";

// Predictive analytics: heuristic conflict forecast (bookable resources) +
// category-level demand trend, both computed from historical data — no AI
// call needed, so this is fast and always available.
export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const [conflictForecast, demandTrend] = await Promise.all([
    computeConflictForecast(user.organizationId),
    computeDemandTrend(user.organizationId),
  ]);

  return NextResponse.json({ conflictForecast, demandTrend });
}
