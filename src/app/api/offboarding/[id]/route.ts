import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

const schema = z.object({ action: z.literal("cancel") });

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"]);
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid action" }, { status: 400 });

  const offboardingCase = await prisma.offboardingCase.findUnique({ where: { id: params.id }, include: { user: { select: { name: true } } } });
  if (!offboardingCase) return NextResponse.json({ error: "Case not found" }, { status: 404 });
  if (offboardingCase.status !== "ACTIVE") return NextResponse.json({ error: "Case is not active" }, { status: 400 });

  await prisma.offboardingCase.update({ where: { id: offboardingCase.id }, data: { status: "CANCELLED" } });
  await logActivity(user.id, `Cancelled offboarding case for ${offboardingCase.user.name}`);
  return NextResponse.json({ ok: true });
}
