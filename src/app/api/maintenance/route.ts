import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";
import { triageDamage } from "@/lib/aiService";
import { PRIORITIES } from "@/lib/constants";
import { checkMaintenanceEscalation, escalationLabel, msUntilNextEscalation } from "@/lib/escalation";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const requests = await prisma.maintenanceRequest.findMany({
    where: { asset: { organizationId: user.organizationId } },
    include: {
      asset: { select: { id: true, tag: true, name: true, status: true } },
      user: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const levels = await Promise.all(
    requests.map((r) => (r.status === "PENDING" ? checkMaintenanceEscalation(r) : Promise.resolve(r.escalationLevel)))
  );

  return NextResponse.json({
    requests: requests.map((r, i) => ({
      ...r,
      escalationLevel: levels[i],
      escalationLabel: escalationLabel(levels[i]),
      msUntilNextEscalation: r.status === "PENDING" ? msUntilNextEscalation(r.lastActionAt, levels[i]) : null,
    })),
  });
}

const createSchema = z.object({
  assetId: z.string(),
  issue: z.string().min(5),
  priority: z.enum(PRIORITIES).optional(),
  photoBase64: z.string().optional(), // data-URL or raw base64 of damage photo
  photoMimeType: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { assetId, issue, priority, photoBase64, photoMimeType } = parsed.data;

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });

  // AI damage triage (vision if a photo came in, text otherwise, heuristic fallback)
  const base64 = photoBase64?.includes(",") ? photoBase64.split(",")[1] : photoBase64;
  const triage = await triageDamage(issue, base64, photoMimeType);
  const finalPriority =
    priority ?? (triage.severity === "High" ? "HIGH" : triage.severity === "Medium" ? "MEDIUM" : "LOW");

  const request = await prisma.maintenanceRequest.create({
    data: {
      assetId,
      userId: user.id,
      issue,
      priority: finalPriority,
      photoUrl: photoBase64 ? `data:${photoMimeType ?? "image/jpeg"};base64,${base64}` : null,
      aiSeverity: triage.severity,
      aiCategory: triage.category,
      aiSummary: triage.summary,
    },
    include: { asset: { select: { tag: true, name: true } } },
  });

  await logActivity(user.id, `Raised ${finalPriority} maintenance request for ${asset.tag}`, asset.id);
  const managers = await prisma.user.findMany({ where: { role: "ASSET_MANAGER" }, select: { id: true } });
  for (const m of managers) {
    await notify(m.id, "Maintenance pending approval", `${asset.tag}: ${triage.summary}`, "MAINTENANCE");
  }
  return NextResponse.json({ request, triageSource: triage.source }, { status: 201 });
}
