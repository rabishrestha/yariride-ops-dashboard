import { NextRequest, NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/auth";
import { findServer } from "@/lib/servers";

export async function GET(req: NextRequest) {
  const auth = authorizeApiRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const serverId = req.nextUrl.searchParams.get("server");
  const server = findServer(serverId);

  if (!server) {
    return NextResponse.json(
      { error: `Unknown server: ${serverId}` },
      { status: 400 },
    );
  }

  if (!server.metricsUrl || !server.apiKey) {
    return NextResponse.json(
      {
        error: `Metrics API URL or key not configured for server "${server.id}"`,
      },
      { status: 500 },
    );
  }

  const hoursParam = req.nextUrl.searchParams.get("hours");
  let url = `${server.metricsUrl}/api/vitals`;

  if (hoursParam !== null) {
    const hours = Number(hoursParam);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 720) {
      return NextResponse.json(
        { error: "Invalid hours parameter" },
        { status: 400 },
      );
    }
    const qs = new URLSearchParams({ hours: String(hours) });
    url = `${url}?${qs.toString()}`;
  }

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${server.apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Upstream ${res.status}`, body: await res.text() },
        { status: res.status },
      );
    }

    const data = await res.json();
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "fetch failed" },
      { status: 502 },
    );
  }
}
