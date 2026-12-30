import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
  getExpectedUsername,
  isAuthConfigured,
  isHttpsRequest,
  verifyCredentials,
} from "@/lib/auth";

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

const attempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function recordFailure(ip: string) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export async function POST(req: NextRequest) {
  if (!isAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Auth is not configured on this server. Set AUTH_SECRET and DASHBOARD_PASSWORD_HASH (or DASHBOARD_PASSWORD).",
      },
      { status: 503 },
    );
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many failed login attempts. Try again in 15 minutes." },
      { status: 429 },
    );
  }

  let body: { username?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  const username = typeof body.username === "string" ? body.username : undefined;

  if (!verifyCredentials(username, password)) {
    recordFailure(ip);
    return NextResponse.json(
      { error: "Invalid credentials" },
      { status: 401 },
    );
  }

  attempts.delete(ip);
  const resolvedUser = getExpectedUsername();
  const token = createSessionToken(resolvedUser);
  if (!token) {
    return NextResponse.json(
      { error: "Failed to create session token" },
      { status: 500 },
    );
  }

  const res = NextResponse.json({ ok: true, username: resolvedUser });
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
