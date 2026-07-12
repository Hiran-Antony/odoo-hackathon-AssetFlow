import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { assessDamagePhoto } from "@/lib/aiService";

const schema = z.object({
  assetId: z.string(),
  imageBase64: z.string(), // raw base64 (no data-URL prefix)
  mimeType: z.string().default("image/jpeg"),
  notes: z.string().optional(),
});

// POST: Analyze an asset condition photo with Gemini vision
export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const { assetId, imageBase64, mimeType, notes } = parsed.data;

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });

  // Strip data-URL prefix if present
  const base64 = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;

  const result = await assessDamagePhoto(base64, mimeType, notes);

  // Store in database
  const assessment = await prisma.damageAssessment.create({
    data: {
      assetId,
      severityScore: result.severity_score,
      damageType: result.damage_type,
      detailedFindings: result.detailed_findings,
      repairCostBracket: result.repair_cost_bracket,
      recommendedAction: result.recommended_action,
      confidence: result.confidence,
      imageUrl: `data:${mimeType};base64,${base64.slice(0, 100)}...`, // store truncated ref
      modelUsed: result.source === "ai" ? "gemini" : "heuristic",
    },
  });

  return NextResponse.json({
    assessment: {
      id: assessment.id,
      severity_score: result.severity_score,
      damage_type: result.damage_type,
      detailed_findings: result.detailed_findings,
      repair_cost_bracket: result.repair_cost_bracket,
      recommended_action: result.recommended_action,
      confidence: result.confidence,
      technician_notes: result.technician_notes,
      deprecation_risk: result.deprecation_risk,
    },
    source: result.source,
  });
}

// GET: Fetch assessment history for an asset
export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const assetId = req.nextUrl.searchParams.get("assetId");
  if (!assetId) return NextResponse.json({ error: "assetId required" }, { status: 400 });

  const assessments = await prisma.damageAssessment.findMany({
    where: { assetId },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  return NextResponse.json({ assessments });
}
