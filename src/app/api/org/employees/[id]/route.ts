import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";
import { ROLES, ROLE_LABELS } from "@/lib/constants";

const patchSchema = z.object({
  role: z.enum(ROLES).optional(),
  departmentId: z.string().nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

// Admin only: promote/demote roles, assign department, deactivate.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN"]);
  if (isErrorResponse(user)) return user;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid data" }, { status: 400 });

  const existing = await prisma.user.findFirst({ where: { id: params.id, organizationId: user.organizationId } });
  if (!existing) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

  const target = await prisma.user.update({ where: { id: params.id }, data: parsed.data });

  if (parsed.data.role) {
    await logActivity(user.id, `Promoted ${target.name} to ${ROLE_LABELS[parsed.data.role]}`);
    await notify(target.id, "Role updated", `You are now ${ROLE_LABELS[parsed.data.role]}.`, "ROLE");
  }
  return NextResponse.json({
    employee: { id: target.id, name: target.name, email: target.email, role: target.role, status: target.status },
  });
}
