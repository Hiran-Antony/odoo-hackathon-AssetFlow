import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";
import { appendLedgerEntry } from "@/lib/ledger";

const schema = z.object({ action: z.enum(["claim", "cancel"]) });

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"]);
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid action" }, { status: 400 });

  const listing = await prisma.marketplaceListing.findUnique({ where: { id: params.id }, include: { asset: true } });
  if (!listing) return NextResponse.json({ error: "Listing not found" }, { status: 404 });
  if (listing.status !== "OPEN") return NextResponse.json({ error: "Listing is no longer open" }, { status: 400 });

  if (parsed.data.action === "cancel") {
    if (listing.listedByUserId !== user.id && user.role !== "ADMIN") {
      return NextResponse.json({ error: "Only the lister or an Admin can cancel this listing" }, { status: 403 });
    }
    await prisma.$transaction([
      prisma.marketplaceListing.update({ where: { id: listing.id }, data: { status: "CANCELLED", resolvedAt: new Date() } }),
      prisma.asset.update({ where: { id: listing.assetId }, data: { status: "AVAILABLE" } }),
    ]);
    await logActivity(user.id, `Cancelled marketplace listing for ${listing.asset.tag}`, listing.assetId);
    return NextResponse.json({ ok: true, status: "CANCELLED" });
  }

  // claim — moves the asset to the claimer's department and custody
  if (!user.departmentId) return NextResponse.json({ error: "You must belong to a department to claim assets" }, { status: 400 });
  if (user.departmentId === listing.fromDepartmentId) {
    return NextResponse.json({ error: "Cannot claim an asset already owned by your own department" }, { status: 400 });
  }

  await prisma.$transaction([
    prisma.marketplaceListing.update({
      where: { id: listing.id },
      data: { status: "CLAIMED", claimedByUserId: user.id, toDepartmentId: user.departmentId, resolvedAt: new Date() },
    }),
    prisma.asset.update({ where: { id: listing.assetId }, data: { status: "AVAILABLE", departmentId: user.departmentId } }),
  ]);

  await logActivity(user.id, `Claimed ${listing.asset.tag} (${listing.asset.name}) from the marketplace for their department`, listing.assetId);
  await notify(listing.listedByUserId, "Marketplace listing claimed", `${listing.asset.tag} (${listing.asset.name}) was claimed by ${user.name}.`, "MARKETPLACE");
  await appendLedgerEntry("MARKETPLACE_CLAIMED", user.id, { assetTag: listing.asset.tag, fromDepartmentId: listing.fromDepartmentId, toDepartmentId: user.departmentId, claimedBy: user.name }, listing.assetId);
  return NextResponse.json({ ok: true, status: "CLAIMED" });
}
