import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity } from "@/lib/services";

export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const categories = await prisma.assetCategory.findMany({
    where: { organizationId: user.organizationId },
    include: { _count: { select: { assets: true } } },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ categories });
}

const createSchema = z.object({ name: z.string().min(2), fields: z.record(z.string(), z.string()).optional() });

export async function POST(req: NextRequest) {
  const user = requireUser(["ADMIN"]);
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid category data" }, { status: 400 });
  const category = await prisma.assetCategory.create({
    data: { organizationId: user.organizationId, name: parsed.data.name, fields: parsed.data.fields ? JSON.stringify(parsed.data.fields) : null },
  });
  await logActivity(user.id, `Created asset category "${category.name}"`);
  return NextResponse.json({ category }, { status: 201 });
}
