import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

const schema = z.object({ email: z.string().email() });

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid email required" }, { status: 400 });
  }

  const { email } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email } });
  
  // We don't want to leak whether a user exists or not, so always return success.
  if (!user) {
    return NextResponse.json({ ok: true, message: "If an account exists, a reset link has been generated." });
  }

  const resetToken = crypto.randomBytes(32).toString("hex");
  const resetTokenExpiry = new Date(Date.now() + 1000 * 60 * 60); // 1 hour

  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken, resetTokenExpiry },
  });

  const resetLink = `http://localhost:3000/reset-password?token=${resetToken}`;
  
  // In a real app, send an email here.
  // For the hackathon demo, we log it to the console so the user/judge can click it.
  console.log("\n=======================================================");
  console.log(`[HACKATHON DEMO] Password reset link for ${email}:`);
  console.log(resetLink);
  console.log("=======================================================\n");

  return NextResponse.json({ ok: true, message: "If an account exists, a reset link has been generated." });
}
