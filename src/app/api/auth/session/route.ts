import { NextRequest, NextResponse, connection } from "next/server";
import {
  getRequestSession,
  isAuthConfigured,
  requiresUsernameField,
  shouldEnforceAuth,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  await connection();
  const configured = isAuthConfigured();
  const enforced = shouldEnforceAuth();
  const session = configured ? getRequestSession(req) : null;

  return NextResponse.json(
    {
      configured,
      authEnforced: enforced,
      requiresUsername: requiresUsernameField(),
      authenticated: Boolean(session),
      username: session?.u ?? null,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
