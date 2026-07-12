import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const departments = await prisma.department.findMany({
    where: { organizationId: user.organizationId },
    include: { _count: { select: { employees: true, assets: true } }, parent: true },
    orderBy: { createdAt: "asc" },
  });
  const users = await prisma.user.findMany({ where: { organizationId: user.organizationId }, select: { id: true, name: true } });
  const byId = Object.fromEntries(users.map((u) => [u.id, u.name]));
  return NextResponse.json({
    departments: departments.map((d) => ({ ...d, headName: d.headId ? byId[d.headId] : null })),
  });
}

const createSchema = z.object({
  name: z.string().min(2),
  headId: z.string().optional().nullable(),
  parentId: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  const user = requireUser(["ADMIN"]);
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid department data" }, { status: 400 });
  const dept = await prisma.department.create({
    data: { organizationId: user.organizationId, name: parsed.data.name, headId: parsed.data.headId ?? null, parentId: parsed.data.parentId ?? null },
  });
  await logActivity(user.id, `Created department "${dept.name}"`);
  return NextResponse.json({ department: dept }, { status: 201 });
}
