import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { parseSearchQuery } from "@/lib/aiService";

const schema = z.object({ query: z.string().min(2) });

// Advanced Semantic Asset Search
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {};
  
  if (filters.statuses?.length) {
    where.status = { in: filters.statuses };
  }
  
  if (filters.categories?.length) {
    const ids = categories
      .filter((c) => filters.categories!.some((fc) => c.name.toLowerCase().includes(fc.toLowerCase())))
      .map((c) => c.id);
    if (ids.length) where.categoryId = { in: ids };
  }
  
  if (filters.departments?.length) {
    const ids = departments
      .filter((d) => filters.departments!.some((fd) => d.name.toLowerCase().includes(fd.toLowerCase())))
      .map((d) => d.id);
    if (ids.length) where.departmentId = { in: ids };
  }
  
  if (filters.keyword) {
    where.OR = [
      { name: { contains: filters.keyword } },
      { tag: { contains: filters.keyword } },
      { serialNumber: { contains: filters.keyword } }
    ];
  }
  
  if (filters.holderName) {
    where.allocations = {
      some: {
        status: "ACTIVE",
        user: { name: { contains: filters.holderName } }
      }
    };
  }
  
  if (filters.minCost !== undefined || filters.maxCost !== undefined) {
    where.acquisitionCost = {};
    if (filters.minCost !== undefined) where.acquisitionCost.gte = filters.minCost;
    if (filters.maxCost !== undefined) where.acquisitionCost.lte = filters.maxCost;
  }
  
  if (filters.condition) {
    where.condition = { contains: filters.condition };
  }
  
  if (filters.bookableOnly) {
    where.isBookable = true;
  }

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
