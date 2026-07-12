import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { verifyLedger } from "@/lib/ledger";

// Trust Ledger — tamper-evident hash chain over every custody-changing event.
export async function GET(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const assetId = req.nextUrl.searchParams.get("assetId");

  const [entries, verify, actors] = await Promise.all([
    prisma.ledgerEntry.findMany({
      // Tenant isolation via the acting user's organization (assetId is nullable).
      where: { ...(assetId ? { assetId } : {}), actor: { organizationId: user.organizationId } },
      include: { asset: { select: { tag: true, name: true } } },
      orderBy: { seq: "desc" },
      take: assetId ? undefined : 100,
    }),
    verifyLedger(),
    prisma.user.findMany({ where: { organizationId: user.organizationId }, select: { id: true, name: true } }),
  ]);
  const actorById = Object.fromEntries(actors.map((a) => [a.id, a.name]));

  return NextResponse.json({
    entries: entries.map((e) => ({
      ...e,
      payload: JSON.parse(e.payload),
      actorName: actorById[e.actorUserId] ?? "Unknown",
    })),
    verify,
  });
}
