import { NextRequest, NextResponse, connection } from "next/server";
import { authorizeApiRequest } from "@/lib/auth";
import { getPublicServers } from "@/lib/servers";

export async function GET(req: NextRequest) {
  await connection();
  const auth = authorizeApiRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  return NextResponse.json(
    { servers: getPublicServers() },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
