import { NextRequest, NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/auth";
import { getMonitors } from "@/lib/monitors";

const FALLBACK_URLS: Record<string, string> = {
  prod: "https://api.yariride.com/health",
  test: "https://api-test.yariride.com/health",
};

function resolveHealthUrl(env: string): string | null {
  const monitors = getMonitors();
  const match = monitors.find(
    (m) => m.type === "json-health" && (m.id === env || m.id === `${env}-api`),
  );
  return match?.url ?? FALLBACK_URLS[env] ?? null;
}

export async function GET(req: NextRequest) {
  const auth = authorizeApiRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const env = req.nextUrl.searchParams.get("env") ?? "prod";
  const url = resolveHealthUrl(env);

  if (!url) {
    return NextResponse.json({ error: `Unknown env: ${env}` }, { status: 400 });
  }

  const start = Date.now();
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });

    const elapsed = Date.now() - start;

    if (!res.ok) {
      return NextResponse.json(
        {
          env,
          status: "unreachable",
          http_status: res.status,
          elapsed_ms: elapsed,
          checked_at: new Date().toISOString(),
          error: `Upstream ${res.status}`,
        },
        { status: 200 },
      );
    }

    const body = await res.json();
    return NextResponse.json({
      env,
      elapsed_ms: elapsed,
      checked_at: new Date().toISOString(),
      ...body,
    });
  } catch (err) {
    const elapsed = Date.now() - start;
    return NextResponse.json({
      env,
      status: "unreachable",
      elapsed_ms: elapsed,
      checked_at: new Date().toISOString(),
      error: err instanceof Error ? err.message : "fetch failed",
    });
  }
}
