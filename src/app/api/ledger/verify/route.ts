import { NextResponse } from "next/server";
import { requireUser, isErrorResponse } from "@/lib/auth";
import { verifyLedger } from "@/lib/ledger";

export async function POST() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;
  const verify = await verifyLedger();
  return NextResponse.json({ verify });
}
