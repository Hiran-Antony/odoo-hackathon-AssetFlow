import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Role } from "./constants";

const SECRET = process.env.JWT_SECRET || "assetflow-secret";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  departmentId: string | null;
  organizationId: string;
};

export function signToken(payload: SessionUser) {
  return jwt.sign(payload, SECRET, { expiresIn: "7d" });
}

export function verifyToken(token: string): SessionUser | null {
  try {
    return jwt.verify(token, SECRET) as SessionUser;
  } catch {
    return null;
  }
}

/** Read the current user from the auth cookie (server-side). */
export function getSessionUser(): SessionUser | null {
  const token = cookies().get("assetflow_token")?.value;
  if (!token) return null;
  return verifyToken(token);
}

/** Guard an API route: returns the user, or a NextResponse error to return directly. */
export function requireUser(roles?: Role[]): SessionUser | NextResponse {
  const user = getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  // Tokens minted before multi-tenancy carry no organizationId — treating
  // them as valid would run queries with an undefined tenant filter. Force
  // a clean re-login instead (the client's 401 handler redirects to /login).
  if (!user.organizationId) {
    return NextResponse.json({ error: "Session expired — please sign in again" }, { status: 401 });
  }
  if (roles && !roles.includes(user.role)) {
    return NextResponse.json(
      { error: `Requires role: ${roles.join(" or ")}` },
      { status: 403 }
    );
  }
  return user;
}

export function isErrorResponse(x: SessionUser | NextResponse): x is NextResponse {
  return x instanceof NextResponse;
}
