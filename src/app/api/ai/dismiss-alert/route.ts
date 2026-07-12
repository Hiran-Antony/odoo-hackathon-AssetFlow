import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";

const schema = z.object({ alertId: z.string() });

// POST: Dismiss a maintenance alert
export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "alertId required" }, { status: 400 });

  const alert = await prisma.maintenanceAlert.findUnique({
    where: { id: parsed.data.alertId },
  });
  if (!alert) return NextResponse.json({ error: "Alert not found" }, { status: 404 });

  await prisma.maintenanceAlert.update({
    where: { id: parsed.data.alertId },
    data: { dismissedAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
