import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  headId: z.string().nullable().optional(),
  parentId: z.string().nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN"]);
  if (isErrorResponse(user)) return user;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid data" }, { status: 400 });
  const dept = await prisma.department.update({ where: { id: params.id }, data: parsed.data });
  await logActivity(user.id, `Updated department "${dept.name}"`);
  return NextResponse.json({ department: dept });
}
