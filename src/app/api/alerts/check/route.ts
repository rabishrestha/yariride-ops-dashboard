import { NextRequest, NextResponse, connection } from "next/server";
import { authorizeApiRequest } from "@/lib/auth";
import {
  buildAlertEmail,
  diffAndUpdateAlertState,
  evaluateMonitorAlerts,
  evaluateSnapshotAlerts,
  getAlertConfigSummary,
  sendAlertNotifications,
  verifyCronSecret,
  type AlertItem,
} from "@/lib/alerts";
import { getMonitors, probeMonitor } from "@/lib/monitors";
import { getServers } from "@/lib/servers";
import type { Snapshot } from "@/lib/types";

async function runCheck(req: NextRequest) {
  await connection();

  const isCronAuthorized = verifyCronSecret(req.headers.get("authorization"));
  if (!isCronAuthorized) {
    const auth = authorizeApiRequest(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
  }

  const servers = getServers();
  const currentAlerts: AlertItem[] = [];
  const fetchErrors: string[] = [];

  for (const srv of servers) {
    if (!srv.metricsUrl || !srv.apiKey) continue;
    try {
      const res = await fetch(`${srv.metricsUrl}/api/vitals`, {
        headers: { Authorization: `Bearer ${srv.apiKey}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        currentAlerts.push({
          key: `${srv.id}:metrics-unreachable`,
          serverId: srv.id,
          serverName: srv.name,
          severity: "critical",
          title: `Metrics API returned HTTP ${res.status}`,
          detail: `Could not fetch vitals for ${srv.name}.`,
        });
        continue;
      }
      const snapshot = (await res.json()) as Snapshot;
      currentAlerts.push(
        ...evaluateSnapshotAlerts(srv.id, srv.name, snapshot),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "fetch failed";
      fetchErrors.push(`${srv.name}: ${message}`);
      currentAlerts.push({
        key: `${srv.id}:metrics-unreachable`,
        serverId: srv.id,
        serverName: srv.name,
        severity: "critical",
        title: "Metrics API unreachable",
        detail: message,
      });
    }
  }

  const webMonitors = getMonitors().filter((m) => m.type === "web");
  if (webMonitors.length > 0) {
    const results = await Promise.all(webMonitors.map((m) => probeMonitor(m)));
    currentAlerts.push(...evaluateMonitorAlerts(results));
  }

  const { toNotify, resolved } = diffAndUpdateAlertState(currentAlerts);
  const config = getAlertConfigSummary();
  let notification: { ok: boolean; channels: string[]; errors: string[] } | null =
    null;

  if ((toNotify.length > 0 || resolved.length > 0) && config.configured) {
    const email = buildAlertEmail(toNotify, resolved);
    notification = await sendAlertNotifications(email);
    // Don't lock failed notifications into cooldown — retry on the next check.
    if (!notification.ok) {
      const retryableKeys = new Set(toNotify.map((a) => a.key));
      diffAndUpdateAlertState(
        currentAlerts.filter((a) => !retryableKeys.has(a.key)),
      );
    }
  }

  return NextResponse.json(
    {
      checked_at: new Date().toISOString(),
      configured: config.configured,
      active_count: currentAlerts.length,
      active: currentAlerts,
      notified_count: toNotify.length,
      resolved_count: resolved.length,
      notification,
      fetch_errors: fetchErrors,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(req: NextRequest) {
  return runCheck(req);
}

export async function POST(req: NextRequest) {
  return runCheck(req);
}
