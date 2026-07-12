import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { generateAuditReport } from "@/lib/aiService";

// POST: Generate an AI-powered audit report
export async function POST() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  // Aggregate all the data needed for the report
  const assets = await prisma.asset.findMany({
    include: {
      category: { select: { name: true } },
    },
  });

  // Status counts
  const statusCounts: Record<string, number> = {};
  for (const a of assets) {
    statusCounts[a.status] = (statusCounts[a.status] ?? 0) + 1;
  }

  // Category counts
  const categoryCounts: Record<string, number> = {};
  for (const a of assets) {
    categoryCounts[a.category.name] = (categoryCounts[a.category.name] ?? 0) + 1;
  }

  // Age brackets
  const now = Date.now();
  const ageBrackets = { "0-2yr": 0, "2-4yr": 0, "4plus_yr": 0 };
  for (const a of assets) {
    const ageYears = (now - new Date(a.createdAt).getTime()) / (365 * 86400000);
    if (ageYears < 2) ageBrackets["0-2yr"]++;
    else if (ageYears < 4) ageBrackets["2-4yr"]++;
    else ageBrackets["4plus_yr"]++;
  }

  // Top 5 by maintenance request count
  const maintCounts = await prisma.maintenanceRequest.groupBy({
    by: ["assetId"],
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: 5,
  });
  const topRepairAssets: { name: string; repair_count: number }[] = [];
  for (const mc of maintCounts) {
    const asset = assets.find((a) => a.id === mc.assetId);
    if (asset) {
      topRepairAssets.push({ name: asset.name, repair_count: mc._count.id });
    }
  }

  // Idle assets (no update in 6 months)
  const sixMonthsAgo = new Date(now - 180 * 86400000);
  const idleAssets = assets
    .filter((a) => new Date(a.updatedAt) < sixMonthsAgo)
    .map((a) => a.name)
    .slice(0, 10);

  const totalValue = assets.reduce((s, a) => s + (a.acquisitionCost ?? 0), 0);

  const result = await generateAuditReport({
    statusCounts,
    categoryCounts,
    ageBrackets,
    topRepairAssets,
    idleAssets,
    totalAssets: assets.length,
    totalValue,
  });

  // Assemble markdown string for download
  let markdown = `# ${result.title}\n\n`;
  markdown += `## Executive Summary\n\n${result.executive_summary}\n\n`;
  for (const section of result.sections) {
    markdown += `## ${section.heading}\n\n${section.content}\n\n`;
  }
  markdown += `\n---\n*Generated: ${result.generated_timestamp}*\n`;

  return NextResponse.json({
    ...result,
    markdown,
    source: result.source,
  });
}
