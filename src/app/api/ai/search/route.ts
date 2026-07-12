import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { parseSearchQuery } from "@/lib/aiService";

const schema = z.object({ query: z.string().min(2) });

// Natural-language asset search: "broken laptops in Engineering" → filters → results.
export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "query required" }, { status: 400 });

  const [categories, departments] = await Promise.all([
    prisma.assetCategory.findMany({ select: { id: true, name: true } }),
    prisma.department.findMany({ select: { id: true, name: true } }),
  ]);

  const filters = await parseSearchQuery(
    parsed.data.query,
    categories.map((c) => c.name),
    departments.map((d) => d.name)
  );

  const where: Record<string, unknown> = {};
  if (filters.status) where.status = filters.status;
  if (filters.category) {
    const cat = categories.find((c) => c.name.toLowerCase() === filters.category!.toLowerCase());
    if (cat) where.categoryId = cat.id;
  }
  if (filters.department) {
    const dept = departments.find((d) => d.name.toLowerCase() === filters.department!.toLowerCase());
    if (dept) where.departmentId = dept.id;
  }
  if (filters.text) where.name = { contains: filters.text };

  const assets = await prisma.asset.findMany({
    where,
    include: {
      category: { select: { name: true } },
      department: { select: { name: true } },
      allocations: { where: { status: "ACTIVE" }, include: { user: { select: { name: true } } }, take: 1 },
    },
    orderBy: { tag: "asc" },
  });

  return NextResponse.json({
    filters,
    source: filters.source,
    assets: assets.map((a) => ({ ...a, currentHolder: a.allocations[0]?.user ?? null, allocations: undefined })),
  });
}
