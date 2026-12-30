import { NextRequest, NextResponse, connection } from "next/server";
import { authorizeApiRequest } from "@/lib/auth";
import {
  getMonitors,
  isFlutterWebConfigured,
  probeMonitor,
} from "@/lib/monitors";

export async function GET(req: NextRequest) {
  await connection();
  const auth = authorizeApiRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const filterId = req.nextUrl.searchParams.get("id");
  const filterType = req.nextUrl.searchParams.get("type");
  const filterServer = req.nextUrl.searchParams.get("server");

  let targets = getMonitors();
  if (filterId) targets = targets.filter((m) => m.id === filterId);
  if (filterType) targets = targets.filter((m) => m.type === filterType);
  if (filterServer) targets = targets.filter((m) => m.serverId === filterServer);

  const results = await Promise.all(targets.map((m) => probeMonitor(m)));

  return NextResponse.json(
    {
      monitors: results,
      webConfigured: isFlutterWebConfigured(),
      checked_at: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
