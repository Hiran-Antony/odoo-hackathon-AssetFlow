import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { signToken } from "@/lib/auth";
import { bootstrapOrganization } from "@/lib/orgBootstrap";

const schema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  organizationName: z.string().min(2).optional(), // creates a new org — this user becomes its ADMIN
  orgSlug: z.string().min(2).optional(), // joins an existing org — this user becomes an EMPLOYEE
});

function slugify(name: string) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

// Two entry points: create a brand-new organization (first user = ADMIN of
// that tenant) or join an existing one by slug (always as EMPLOYEE — roles
// within an org are still promoted by that org's Admin only).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const { name, email, password, organizationName, orgSlug } = parsed.data;
  if (!organizationName && !orgSlug) {
    return NextResponse.json({ error: "Provide either organizationName (to create a new org) or orgSlug (to join one)" }, { status: 400 });
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
  }

  let organizationId: string;
  let role: "ADMIN" | "EMPLOYEE";

  if (organizationName) {
    const baseSlug = slugify(organizationName);
    let slug = baseSlug;
    let suffix = 1;
    while (await prisma.organization.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${++suffix}`;
    }
    const org = await prisma.organization.create({ data: { name: organizationName, slug } });
    await bootstrapOrganization(org.id);
    organizationId = org.id;
    role = "ADMIN";
  } else {
    const org = await prisma.organization.findUnique({ where: { slug: orgSlug } });
    if (!org) return NextResponse.json({ error: "No organization found with that code" }, { status: 404 });
    organizationId = org.id;
    role = "EMPLOYEE";
  }

  const user = await prisma.user.create({
    data: { organizationId, name, email, password: bcrypt.hashSync(password, 10), role },
  });

  const session = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role as "ADMIN" | "EMPLOYEE",
    departmentId: user.departmentId,
    organizationId: user.organizationId,
  };
  const res = NextResponse.json({ user: session });
  res.cookies.set("assetflow_token", signToken(session), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
