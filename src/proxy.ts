import { NextRequest, NextResponse } from "next/server";
import {
  getRequestSession,
  isAuthConfigured,
  shouldEnforceAuth,
} from "@/lib/auth";

const PUBLIC_PATHS = new Set(["/login"]);

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (pathname.startsWith("/api/auth/") || pathname === "/api/alerts/check") {
    return NextResponse.next();
  }

  const isApi = pathname.startsWith("/api/");
  const isLogin = PUBLIC_PATHS.has(pathname);

  if (!shouldEnforceAuth()) {
    return NextResponse.next();
  }

  if (!isAuthConfigured()) {
    if (isApi) {
      return NextResponse.json(
        {
          error:
            "Dashboard authentication is not configured. Set AUTH_SECRET and DASHBOARD_PASSWORD_HASH (or DASHBOARD_PASSWORD).",
        },
        { status: 503 },
      );
    }
    if (!isLogin) {
      return NextResponse.redirect(new URL("/login", req.url));
    }
    return NextResponse.next();
  }

  const session = getRequestSession(req);

  if (isLogin) {
    if (session) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  if (!session) {
    if (isApi) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    const nextPath = `${pathname}${search}`;
    if (nextPath && nextPath !== "/") {
      loginUrl.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
