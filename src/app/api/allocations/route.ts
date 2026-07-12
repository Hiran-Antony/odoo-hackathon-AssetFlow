import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { logActivity, notify } from "@/lib/services";
import { appendLedgerEntry } from "@/lib/ledger";

export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const active = req.nextUrl.searchParams.get("active");
  const allocations = await prisma.allocation.findMany({
    where: {
      ...(active === "true" ? { status: "ACTIVE" } : {}),
      asset: { organizationId: user.organizationId },
    },
    include: {
      asset: { select: { id: true, tag: true, name: true, status: true } },
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ allocations });
}

const createSchema = z.object({
  assetId: z.string(),
  userId: z.string(),
  expectedReturn: z.string().optional(),
  conditionOut: z.string().optional(),
});

// CONFLICT LOGIC: 409 with holder details if asset isn't AVAILABLE.
export async function POST(req: NextRequest) {
  const user = requireUser(["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"]);
  if (isErrorResponse(user)) return user;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid allocation data" }, { status: 400 });
  const { assetId, userId, expectedReturn, conditionOut } = parsed.data;

  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: {
      allocations: { where: { status: "ACTIVE" }, include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });

  if (asset.status !== "AVAILABLE") {
    const holder = asset.allocations[0];
    return NextResponse.json(
      {
        error: "Asset currently held",
        status: asset.status,
        heldBy: holder
          ? {
              id: holder.user.id,
              name: holder.user.name,
              email: holder.user.email,
              since: holder.createdAt,
              expectedReturn: holder.expectedReturn,
              overdueDays:
                holder.expectedReturn && holder.expectedReturn < new Date()
                  ? Math.floor((Date.now() - holder.expectedReturn.getTime()) / 86400000)
                  : 0,
            }
          : null,
        action: "TRANSFER_REQUEST",
      },
      { status: 409 }
    );
  }

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

  const [allocation] = await prisma.$transaction([
    prisma.allocation.create({
      data: { assetId, userId, expectedReturn: expectedReturn ? new Date(expectedReturn) : null, conditionOut: conditionOut ?? asset.condition },
    }),
    prisma.asset.update({ where: { id: assetId }, data: { status: "ALLOCATED" } }),
  ]);

  await logActivity(user.id, `Allocated ${asset.tag} (${asset.name}) to ${target.name}`, asset.id);
  await notify(target.id, "Asset allocated to you", `${asset.tag} — ${asset.name} is now in your custody.`, "ASSET");
  await appendLedgerEntry("ALLOCATED", user.id, { assetTag: asset.tag, holderId: target.id, holderName: target.name, expectedReturn }, asset.id);
  return NextResponse.json({ allocation }, { status: 201 });
}
