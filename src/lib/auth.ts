import crypto from "node:crypto";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE_NAME = "yariride_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  u: string;
  iat: number;
  exp: number;
}

function getAuthSecret(): string | null {
  const secret = process.env.AUTH_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

export function getExpectedUsername(): string {
  return process.env.DASHBOARD_USERNAME?.trim() || "admin";
}

export function requiresUsernameField(): boolean {
  return Boolean(process.env.DASHBOARD_USERNAME?.trim());
}

export function hasPasswordConfigured(): boolean {
  return Boolean(
    process.env.DASHBOARD_PASSWORD_HASH?.trim() ||
      process.env.DASHBOARD_PASSWORD,
  );
}

export function isAuthConfigured(): boolean {
  return hasPasswordConfigured() && Boolean(getAuthSecret());
}

export function shouldEnforceAuth(): boolean {
  if (isAuthConfigured()) return true;
  // Always fail closed in production so unconfigured deploys don't expose metrics.
  return process.env.NODE_ENV === "production";
}

function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyCredentials(
  usernameInput: string | undefined,
  passwordInput: string,
): boolean {
  if (!passwordInput || !hasPasswordConfigured()) return false;

  const expectedUser = getExpectedUsername();
  const userMatches = requiresUsernameField()
    ? timingSafeEqualString((usernameInput ?? "").trim(), expectedUser)
    : true;

  let passMatches = false;
  const storedHash = process.env.DASHBOARD_PASSWORD_HASH?.trim();
  const storedPlain = process.env.DASHBOARD_PASSWORD;

  if (storedHash) {
    passMatches = verifyScryptHash(passwordInput, storedHash);
  } else if (storedPlain) {
    passMatches = timingSafeEqualString(passwordInput, storedPlain);
  }

  return userMatches && passMatches;
}

function verifyScryptHash(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;

  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    if (salt.length === 0 || expected.length === 0) return false;
    const derived = crypto.scryptSync(password, salt, expected.length);
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function createSessionToken(username: string): string | null {
  const secret = getAuthSecret();
  if (!secret) return null;

  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    u: username,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined,
): SessionPayload | null {
  if (!token) return null;
  const secret = getAuthSecret();
  if (!secret) return null;

  const dot = token.indexOf(".");
  if (dot <= 0) return null;

  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  if (
    sig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as Partial<SessionPayload>;

    if (
      typeof payload.u !== "string" ||
      typeof payload.exp !== "number" ||
      typeof payload.iat !== "number"
    ) {
      return null;
    }

    if (payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return { u: payload.u, iat: payload.iat, exp: payload.exp };
  } catch {
    return null;
  }
}

export function getRequestSession(req: NextRequest): SessionPayload | null {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function authorizeApiRequest(req: NextRequest):
  | { ok: true; username: string }
  | { ok: false; status: number; error: string } {
  if (!shouldEnforceAuth()) {
    return { ok: true, username: "dev" };
  }

  if (!isAuthConfigured()) {
    return {
      ok: false,
      status: 503,
      error:
        "Authentication is not configured. Set AUTH_SECRET and DASHBOARD_PASSWORD_HASH (or DASHBOARD_PASSWORD).",
    };
  }

  const session = getRequestSession(req);
  if (!session) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  return { ok: true, username: session.u };
}

export function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) {
    return proto.split(",")[0].trim() === "https";
  }
  return req.nextUrl.protocol === "https:";
}

export function safeRedirectPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  if (raw.startsWith("/login")) return "/";
  return raw;
}
