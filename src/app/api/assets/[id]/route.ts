import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { ASSET_STATUSES } from "@/lib/constants";
import { logActivity } from "@/lib/services";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const asset = await prisma.asset.findFirst({
    where: { id: params.id, organizationId: user.organizationId },
    include: {
      category: true,
      department: true,
      allocations: { include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } },
      maintenanceRequests: { include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } },
      auditItems: { include: { auditCycle: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      bookings: { include: { user: { select: { id: true, name: true } } }, orderBy: { startTime: "desc" }, take: 10 },
      damageAssessments: { orderBy: { createdAt: "desc" } },
      maintenanceAlerts: { orderBy: { createdAt: "desc" } },
      _count: { select: { maintenanceRequests: true } },
    },
  });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });

  // Digital Twin: combined lifecycle timeline
  type Event = { date: string; type: string; label: string; icon: string };
  const timeline: Event[] = [
    { date: (asset.acquisitionDate ?? asset.createdAt).toISOString(), type: "REGISTERED", label: `Registered as ${asset.tag}`, icon: "package" },
    ...asset.allocations.flatMap((al) => {
      const ev: Event[] = [{ date: al.createdAt.toISOString(), type: "ALLOCATED", label: `Allocated to ${al.user.name}`, icon: "user" }];
      if (al.returnedAt) ev.push({ date: al.returnedAt.toISOString(), type: "RETURNED", label: `Returned by ${al.user.name}${al.conditionIn ? ` (${al.conditionIn})` : ""}`, icon: "check" });
      return ev;
    }),
    ...asset.maintenanceRequests.flatMap((m) => {
      const ev: Event[] = [{ date: m.createdAt.toISOString(), type: "MAINTENANCE", label: `Maintenance (${m.priority}): ${m.issue.slice(0, 60)}`, icon: "wrench" }];
      if (m.resolvedAt) ev.push({ date: m.resolvedAt.toISOString(), type: "MAINTENANCE_RESOLVED", label: "Maintenance resolved", icon: "check" });
      return ev;
    }),
    ...asset.auditItems.map((ai) => ({
      date: ai.createdAt.toISOString(), type: "AUDIT",
      label: `Audit "${ai.auditCycle.name}": ${ai.finding ?? "pending"}`,
      icon: ai.finding === "VERIFIED" ? "check" : "alert",
    })),
    ...asset.damageAssessments.map((d) => ({
      date: d.createdAt.toISOString(), type: "DAMAGE",
      label: d.severityScore >= 7 ? `⚠️ Critical damage recorded (Severity ${d.severityScore}/10)` : `Damage assessed — Severity ${d.severityScore}/10 (${d.damageType})`,
      icon: d.severityScore >= 7 ? "alert" : "camera",
    })),
    ...asset.maintenanceAlerts.map((ma) => ({
      date: ma.createdAt.toISOString(), type: "ALERT_RAISED",
      label: `Maintenance alert raised — ${ma.alertType} (${ma.priority})`,
      icon: "wrench",
    })),
    ...asset.maintenanceAlerts.filter(ma => ma.dismissedAt).map((ma) => ({
      date: ma.dismissedAt!.toISOString(), type: "ALERT_DISMISSED",
      label: `Alert dismissed`,
      icon: "check",
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  // Predictive alerts
  const alerts: string[] = [];
  const lastMaint = asset.maintenanceRequests.find((m) => m.resolvedAt)?.resolvedAt;
  const monthsSince = (d: Date) => (Date.now() - d.getTime()) / (30 * 24 * 3600 * 1000);
  if (lastMaint && monthsSince(lastMaint) > 6) {
    alerts.push(`Last maintenance was ${Math.floor(monthsSince(lastMaint))} months ago — schedule recommended.`);
  } else if (!lastMaint && asset.acquisitionDate && monthsSince(asset.acquisitionDate) > 8 && !["RETIRED", "DISPOSED", "LOST"].includes(asset.status)) {
    alerts.push("No maintenance on record since acquisition — inspection recommended.");
  }
  if (asset.discrepancyCount >= 2) {
    alerts.push(`Flagged in ${asset.discrepancyCount} audit cycles — retirement review recommended.`);
  }
  const activeAlloc = asset.allocations.find((a) => a.status === "ACTIVE");
  if (activeAlloc?.expectedReturn && activeAlloc.expectedReturn < new Date()) {
    const days = Math.floor((Date.now() - activeAlloc.expectedReturn.getTime()) / (24 * 3600 * 1000));
    alerts.push(`Return overdue by ${days} day${days === 1 ? "" : "s"} (held by ${activeAlloc.user.name}).`);
  }

  const latestSeverity = asset.damageAssessments[0]?.severityScore ?? 0;

  return NextResponse.json({
    asset: {
      ...asset,
      repairCount: asset._count.maintenanceRequests,
      latestSeverity,
      damageAssessments: undefined,
      maintenanceAlerts: undefined,
      _count: undefined,
    },
    timeline,
    alerts,
    currentHolder: activeAlloc ? { ...activeAlloc.user, since: activeAlloc.createdAt, expectedReturn: activeAlloc.expectedReturn } : null,
  });
}

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  condition: z.string().optional(),
  location: z.string().optional(),
  departmentId: z.string().nullable().optional(),
  isBookable: z.boolean().optional(),
  status: z.enum(ASSET_STATUSES).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER"]);
  if (isErrorResponse(user)) return user;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid data" }, { status: 400 });
  const existing = await prisma.asset.findFirst({ where: { id: params.id, organizationId: user.organizationId } });
  if (!existing) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  const asset = await prisma.asset.update({ where: { id: params.id }, data: parsed.data });
  if (parsed.data.status) await logActivity(user.id, `Set ${asset.tag} status to ${parsed.data.status}`, asset.id);
  return NextResponse.json({ asset });
}
