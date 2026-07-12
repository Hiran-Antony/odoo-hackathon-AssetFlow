import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { signToken } from "@/lib/auth";
import type { Role } from "@/lib/constants";

export async function GET(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  
  if (!token?.email) {
    return NextResponse.json({ ok: false, error: "No NextAuth token" }, { status: 401 });
  }

  const dbUser = await prisma.user.findUnique({
    where: { email: token.email },
  });

  if (!dbUser) {
    return NextResponse.json({ ok: false, error: "User not found" }, { status: 404 });
  }

  const res = NextResponse.json({ ok: true });
  
  res.cookies.set("assetflow_token", signToken({
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    role: dbUser.role as Role,
    departmentId: dbUser.departmentId,
    organizationId: dbUser.organizationId,
  }), {
    httpOnly: true,
    path: "/",
    maxAge: 7 * 24 * 60 * 60, // 7 days
  });

  return res;
}
