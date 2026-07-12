import { NextRequest, NextResponse } from "next/server";

// Edge middleware: presence check + redirect. Full JWT verification happens
// in API routes / server components (jsonwebtoken is Node-only).
export function middleware(req: NextRequest) {
  const legacyToken = req.cookies.get("assetflow_token")?.value;
  const nextAuthToken = req.cookies.get("next-auth.session-token")?.value || req.cookies.get("__Secure-next-auth.session-token")?.value;
  const token = legacyToken || nextAuthToken;
  const { pathname } = req.nextUrl;

  const isAuthPage = pathname === "/login" || pathname === "/signup";
  const isProtected = pathname.startsWith("/dashboard");

  if (isProtected && !token) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  if (isAuthPage && token) {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/login", "/signup"],
};
