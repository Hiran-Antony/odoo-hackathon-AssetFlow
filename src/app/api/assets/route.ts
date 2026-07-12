import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, nextAssetTag } from "@/lib/services";
import { ASSET_STATUSES } from "@/lib/constants";

export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const sp = req.nextUrl.searchParams;

  const where: Record<string, unknown> = { organizationId: user.organizationId };
  const status = sp.get("status");
  const categoryId = sp.get("categoryId");
  const departmentId = sp.get("departmentId");
  const bookable = sp.get("bookable");
  const q = sp.get("q");
  if (status) where.status = status;
  if (categoryId) where.categoryId = categoryId;
  if (departmentId) where.departmentId = departmentId;
  if (bookable === "true") where.isBookable = true;
  if (q) {
    where.OR = [
      { name: { contains: q } },
      { tag: { contains: q.toUpperCase() } },
      { serialNumber: { contains: q } },
      { location: { contains: q } },
    ];
  }

  const assets = await prisma.asset.findMany({
    where,
    include: {
      category: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      allocations: {
        where: { status: "ACTIVE" },
        include: { user: { select: { id: true, name: true } } },
        take: 1,
      },
      damageAssessments: { select: { severityScore: true }, orderBy: { createdAt: "desc" }, take: 1 },
      _count: { select: { maintenanceRequests: true } },
    },
    orderBy: { tag: "asc" },
  });

  return NextResponse.json({
    assets: assets.map((a) => {
      const latestSeverity = a.damageAssessments[0]?.severityScore ?? 0;
      return {
        ...a,
        repairCount: a._count.maintenanceRequests,
        latestSeverity,
        currentHolder: a.allocations[0]?.user ?? null,
        expectedReturn: a.allocations[0]?.expectedReturn ?? null,
        allocations: undefined,
        damageAssessments: undefined,
        _count: undefined,
      };
    }),
  });
}

const createSchema = z.object({
  name: z.string().min(2),
  categoryId: z.string(),
  serialNumber: z.string().optional(),
  condition: z.string().default("Good"),
  location: z.string().optional(),
  departmentId: z.string().nullable().optional(),
  isBookable: z.boolean().default(false),
  acquisitionDate: z.string().optional(),
  acquisitionCost: z.number().optional(),
  status: z.enum(ASSET_STATUSES).default("AVAILABLE"),
});

export async function POST(req: NextRequest) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER"]);
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data;

  const asset = await prisma.asset.create({
    data: {
      organizationId: user.organizationId,
      tag: await nextAssetTag(user.organizationId),
      name: d.name,
      categoryId: d.categoryId,
      serialNumber: d.serialNumber,
      condition: d.condition,
      location: d.location,
      departmentId: d.departmentId ?? null,
      isBookable: d.isBookable,
      acquisitionDate: d.acquisitionDate ? new Date(d.acquisitionDate) : null,
      acquisitionCost: d.acquisitionCost,
      status: d.status,
    },
  });
  await logActivity(user.id, `Registered asset ${asset.tag} (${asset.name})`, asset.id);
  return NextResponse.json({ asset }, { status: 201 });
}
