import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";
import { offboardingUrgency, daysUntil } from "@/lib/offboarding";
import type { Role } from "@/lib/constants";

const INITIATOR_ROLES: Role[] = ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"];

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const cases = await prisma.offboardingCase.findMany({
    where: { user: { organizationId: user.organizationId } },
    include: {
      user: { select: { id: true, name: true, email: true, department: { select: { name: true } } } },
      initiatedBy: { select: { name: true } },
      items: { include: { asset: { select: { id: true, tag: true, name: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    cases: cases.map((c) => ({
      ...c,
      urgency: c.status === "ACTIVE" ? offboardingUrgency(c.lastWorkingDay) : null,
      daysRemaining: c.status === "ACTIVE" ? daysUntil(c.lastWorkingDay) : null,
      totalAssets: c.items.length,
      returnedAssets: c.items.filter((i) => i.status === "RETURNED").length,
    })),
  });
}

const createSchema = z.object({ userId: z.string(), lastWorkingDay: z.string() });

// Initiate offboarding: auto-finds every asset the employee currently holds
// and creates a recall checklist for each one.
export async function POST(req: NextRequest) {
  const user = requireUser(INITIATOR_ROLES);
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "userId and lastWorkingDay are required" }, { status: 400 });
  const { userId, lastWorkingDay } = parsed.data;

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

  const existing = await prisma.offboardingCase.findFirst({ where: { userId, status: "ACTIVE" } });
  if (existing) return NextResponse.json({ error: "An active offboarding case already exists for this employee" }, { status: 409 });

  const activeAllocations = await prisma.allocation.findMany({
    where: { userId, status: "ACTIVE" },
    include: { asset: { select: { id: true, tag: true, name: true } } },
  });

  const offboardingCase = await prisma.offboardingCase.create({
    data: {
      userId,
      initiatedByUserId: user.id,
      lastWorkingDay: new Date(lastWorkingDay),
      items: { create: activeAllocations.map((a) => ({ assetId: a.assetId })) },
    },
    include: { items: { include: { asset: { select: { tag: true, name: true } } } } },
  });

  await logActivity(
    user.id,
    `Started offboarding for ${target.name} (last day ${new Date(lastWorkingDay).toLocaleDateString()}) — ${activeAllocations.length} asset(s) to recover`
  );
  await notify(
    target.id,
    "Asset recovery checklist started",
    activeAllocations.length > 0
      ? `Please return ${activeAllocations.length} asset(s) by your last working day (${new Date(lastWorkingDay).toLocaleDateString()}): ${activeAllocations.map((a) => a.asset.tag).join(", ")}.`
      : "Your offboarding has started — no assets currently in your custody.",
    "OFFBOARDING"
  );
  const managers = await prisma.user.findMany({ where: { role: "ASSET_MANAGER" }, select: { id: true } });
  for (const m of managers) {
    await notify(m.id, "Employee offboarding started", `${target.name} is leaving on ${new Date(lastWorkingDay).toLocaleDateString()} — ${activeAllocations.length} asset(s) need recovery.`, "OFFBOARDING");
  }

  return NextResponse.json({ case: offboardingCase }, { status: 201 });
}
