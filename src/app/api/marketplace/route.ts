import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";

export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const status = req.nextUrl.searchParams.get("status") ?? "OPEN";
  const listings = await prisma.marketplaceListing.findMany({
    where: {
      ...(status === "ALL" ? {} : { status }),
      asset: { organizationId: user.organizationId },
    },
    include: {
      asset: { select: { id: true, tag: true, name: true, status: true, condition: true, location: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  const userIds = Array.from(new Set(listings.flatMap((l) => [l.listedByUserId, l.claimedByUserId].filter(Boolean) as string[])));
  const deptIds = Array.from(new Set(listings.flatMap((l) => [l.fromDepartmentId, l.toDepartmentId].filter(Boolean) as string[])));
  const [users, depts] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
    prisma.department.findMany({ where: { id: { in: deptIds } }, select: { id: true, name: true } }),
  ]);
  const userById = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const deptById = Object.fromEntries(depts.map((d) => [d.id, d.name]));

  return NextResponse.json({
    listings: listings.map((l) => ({
      ...l,
      listedByName: userById[l.listedByUserId] ?? null,
      claimedByName: l.claimedByUserId ? userById[l.claimedByUserId] ?? null : null,
      fromDepartmentName: l.fromDepartmentId ? deptById[l.fromDepartmentId] ?? null : null,
      toDepartmentName: l.toDepartmentId ? deptById[l.toDepartmentId] ?? null : null,
    })),
  });
}

const createSchema = z.object({ assetId: z.string(), note: z.string().optional() });

// List an idle AVAILABLE asset from your department for other departments to claim.
export async function POST(req: NextRequest) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"]);
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid listing data" }, { status: 400 });

  const asset = await prisma.asset.findUnique({ where: { id: parsed.data.assetId } });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  if (asset.status !== "AVAILABLE") return NextResponse.json({ error: "Only AVAILABLE assets can be listed" }, { status: 400 });

  const existing = await prisma.marketplaceListing.findFirst({ where: { assetId: asset.id, status: "OPEN" } });
  if (existing) return NextResponse.json({ error: "Asset is already listed" }, { status: 409 });

  const listing = await prisma.marketplaceListing.create({
    data: {
      assetId: asset.id,
      listedByUserId: user.id,
      fromDepartmentId: asset.departmentId,
      note: parsed.data.note,
    },
  });
  await prisma.asset.update({ where: { id: asset.id }, data: { status: "RESERVED" } });
  await logActivity(user.id, `Listed ${asset.tag} (${asset.name}) on the cross-department marketplace`, asset.id);

  const otherHeads = await prisma.user.findMany({
    where: { role: { in: ["DEPARTMENT_HEAD", "ASSET_MANAGER"] }, departmentId: { not: asset.departmentId } },
    select: { id: true },
  });
  for (const h of otherHeads) {
    await notify(h.id, "Asset available on marketplace", `${asset.tag} (${asset.name}) is now available for your department to claim.`, "MARKETPLACE");
  }
  return NextResponse.json({ listing }, { status: 201 });
}
