"use client";
import React, { useState } from "react";
import {
  Activity,
  Database,
  Cloud,
  RadioTower,
  Globe,
} from "lucide-react";
import { useLatest, useSampledHistory } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { StatusTile } from "@/components/status-tile";
import { HostCard } from "@/components/host-card";
import { SecurityCard } from "@/components/security-card";
import { DockerStatsTable } from "@/components/docker-stats-table";
import { LineChartCard } from "@/components/line-chart-card";
import { WarningBanner } from "@/components/warning-banner";
import { SuggestionCard } from "@/components/suggestion-card";
import { WebMonitorsCard } from "@/components/web-monitors-card";
import { TopProcsCard } from "@/components/top-procs-card";
import { CertsCard } from "@/components/certs-card";
import { LogSpaceWarning } from "@/components/log-space-warning";
import { Skeleton } from "@/components/ui/skeleton";
import {
  parseUsedTotal,
  parseDiskPct,
  parseLoad1,
  statusFromString,
} from "@/lib/parse";

const TIME_RANGES = [
  { key: "6h", label: "6h", hours: 6, every: 1, xFormat: "HH:mm" },
  { key: "24h", label: "24h", hours: 24, every: 1, xFormat: "HH:mm" },
  { key: "7d", label: "7d", hours: 168, every: 4, xFormat: "MMM d" },
] as const;

type RangeKey = (typeof TIME_RANGES)[number]["key"];

export default function OverviewPage() {
  const [rangeKey, setRangeKey] = useState<RangeKey>("24h");
  const activeRange =
    TIME_RANGES.find((r) => r.key === rangeKey) ?? TIME_RANGES[1];

  const { data: latest, error, isLoading } = useLatest();
  const { data: history } = useSampledHistory(
    activeRange.hours,
    activeRange.every,
  );

  const memPoints =
    history?.map((s) => ({
      t: new Date(s.timestamp).getTime(),
      host: +parseUsedTotal(s.host.mem).used.toFixed(0),
      prod: s.api?.prod?.mem_mb ?? 0,
      test: s.api?.test?.mem_mb ?? 0,
    })) ?? [];

  const latencyPoints =
    history?.map((s) => ({
      t: new Date(s.timestamp).getTime(),
      edge: s.cloudflare_latency?.prod_ttfb_ms ?? 0,
      origin: s.api?.prod?.http_time_ms ?? 0,
    })) ?? [];

  const diskPoints =
    history?.map((s) => ({
      t: new Date(s.timestamp).getTime(),
      root: +parseDiskPct(s.host.disk_root).pct.toFixed(1),
      opt: +parseDiskPct(s.host.disk_opt).pct.toFixed(1),
    })) ?? [];

  const hasCpuPct = history?.some((s) => typeof s.host.cpu_pct === "number") ?? false;
  const cpuLoadPoints =
    history?.map((s) => ({
      t: new Date(s.timestamp).getTime(),
      load1: +parseLoad1(s.host.load).toFixed(2),
      ...(typeof s.host.cpu_pct === "number"
        ? { cpu: +s.host.cpu_pct.toFixed(1) }
        : {}),
    })) ?? [];

  if (error && !latest) {
    return (
      <p className="text-red-500">
        Failed to load initial metrics: {(error as Error).message}
      </p>
    );
  }

  if (isLoading || !latest) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-64" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  const highLatency = (latest.cloudflare_latency?.prod_ttfb_ms ?? 0) > 2000;
  const diskPct = parseDiskPct(latest.host.disk_root).pct;
  const highInodes = (latest.host.inode_root_pct ?? 0) > 80;
  const anyRestarts =
    (latest.api?.prod?.restarts ?? 0) > 0 || (latest.api?.test?.restarts ?? 0) > 0;
  const expiringCerts =
    latest.certs?.filter((c) => c.days_left >= 0 && c.days_left < 14) ?? [];
  const failedUnits = latest.host.systemd_failed ?? [];
  const localApps = Object.entries(latest.apps ?? {});

  return (
    <div className="space-y-6">
      {highLatency && (
        <WarningBanner
          message={`High Cloudflare Edge Latency detected (${latest.cloudflare_latency.prod_ttfb_ms} ms). Consider Argo Smart Routing.`}
        />
      )}

      {expiringCerts.length > 0 && (
        <WarningBanner
          message={`TLS certificate expiring soon: ${expiringCerts
            .map((c) => `${c.domain} (${c.days_left}d)`)
            .join(", ")}.`}
        />
      )}

      {failedUnits.length > 0 && (
        <WarningBanner
          message={`Failed systemd units detected: ${failedUnits.join(", ")}.`}
        />
      )}

      <LogSpaceWarning host={latest.host} />

      {/* Status tiles */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatusTile
          title="Prod API"
          status={statusFromString(latest.api?.prod?.status)}
          primary={latest.api?.prod?.status ?? "—"}
          secondary={`${latest.api?.prod?.http_time_ms ?? "?"} ms · ${latest.api?.prod?.http_status ?? "—"}`}
          icon={Activity}
        />
        <StatusTile
          title="Test API"
          status={statusFromString(latest.api?.test?.status)}
          primary={latest.api?.test?.status ?? "—"}
          secondary={`${latest.api?.test?.http_time_ms ?? "?"} ms · ${latest.api?.test?.http_status ?? "—"}`}
          icon={RadioTower}
        />
        <StatusTile
          title="Postgres"
          status={latest.infra?.postgres?.active_conns >= 0 ? "ok" : "unknown"}
          primary={`${latest.infra?.postgres?.active_conns ?? "?"} conns`}
          secondary={`ride ${latest.infra?.postgres?.size_ride ?? "?"} · test ${latest.infra?.postgres?.size_test ?? "?"}`}
          icon={Database}
        />
        <StatusTile
          title="Cloudflare Tunnel"
          status={statusFromString(latest.cloudflared?.status)}
          primary={latest.cloudflared?.status ?? "—"}
          secondary={`${latest.cloudflared?.connections ?? "?"} conns · ${latest.cloudflared?.protocol ?? "—"}`}
          icon={Cloud}
        />
      </section>

      {/* Local app checks reported by vitals.sh (e.g. flutter_web) */}
      {localApps.length > 0 && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {localApps.map(([key, app]) => (
            <StatusTile
              key={key}
              title={key.replace(/_/g, " ")}
              status={statusFromString(app.status)}
              primary={app.http_status ?? app.status}
              secondary={`local ${app.http_time_ms} ms${
                typeof app.public_ttfb_ms === "number" && app.public_ttfb_ms > 0
                  ? ` · edge ${app.public_ttfb_ms} ms`
                  : ""
              }`}
              icon={Globe}
            />
          ))}
        </section>
      )}

      {/* Suggestions */}
      {(diskPct > 80 || highInodes || anyRestarts || latest.host.reboot_required) && (
        <section className="grid gap-4 md:grid-cols-2">
          {(diskPct > 80 || highInodes) && (
            <SuggestionCard
              title={
                highInodes
                  ? `Inode usage above 80% (${latest.host.inode_root_pct}%)`
                  : "Disk usage above 80%"
              }
            >
              Consider rotating logs and pruning unused Docker data from the{" "}
              <a href="/housekeeping" className="underline">
                Housekeeping
              </a>{" "}
              page.
            </SuggestionCard>
          )}
          {anyRestarts && (
            <SuggestionCard title="API restarts detected">
              One of the API containers or services has restarted recently. Check
              Infrastructure or run diagnostics in Housekeeping.
            </SuggestionCard>
          )}
          {latest.host.reboot_required && (
            <SuggestionCard title="System reboot required">
              Kernel or core packages were updated on this VPS. Schedule a brief
              maintenance window to reboot.
            </SuggestionCard>
          )}
        </section>
      )}

      {/* Web apps (Flutter Web, etc.) */}
      <WebMonitorsCard compact />

      {/* Host + Security */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HostCard host={latest.host} />
        <SecurityCard security={latest.security} />
      </section>

      {/* Top processes + TLS certs (when Increment 8 vitals.sh is active) */}
      {(latest.host.top_procs?.length || latest.certs?.length) ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <TopProcsCard procs={latest.host.top_procs} />
          <CertsCard certs={latest.certs} />
        </section>
      ) : null}

      {/* Charts */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-medium">Trends</h2>
          <div className="flex items-center gap-1 rounded-lg border bg-background p-0.5">
            {TIME_RANGES.map((r) => (
              <Button
                key={r.key}
                size="xs"
                variant={rangeKey === r.key ? "default" : "ghost"}
                onClick={() => setRangeKey(r.key)}
              >
                {r.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {history ? (
            <>
              <LineChartCard
                title={`Memory usage (MB) — ${activeRange.label}`}
                data={memPoints}
                series={[
                  { key: "host", label: "Host", color: "#6366f1" },
                  { key: "prod", label: "Prod API", color: "#ef4444" },
                  { key: "test", label: "Test API", color: "#3b82f6" },
                ]}
                unit=" MB"
                xFormat={activeRange.xFormat}
              />
              <LineChartCard
                title={`Edge latency vs Origin response (ms) — ${activeRange.label}`}
                data={latencyPoints}
                series={[
                  { key: "edge", label: "Cloudflare TTFB", color: "#f59e0b" },
                  { key: "origin", label: "Origin", color: "#10b981" },
                ]}
                unit=" ms"
                xFormat={activeRange.xFormat}
              />
              <LineChartCard
                title={
                  hasCpuPct
                    ? `CPU (%) & Load (1m) — ${activeRange.label}`
                    : `System Load (1m) — ${activeRange.label}`
                }
                data={cpuLoadPoints}
                series={[
                  ...(hasCpuPct
                    ? [{ key: "cpu", label: "CPU %", color: "#ec4899" }]
                    : []),
                  { key: "load1", label: "Load 1m", color: "#14b8a6" },
                ]}
                xFormat={activeRange.xFormat}
              />
              <LineChartCard
                title={`Disk usage (%) — ${activeRange.label}`}
                data={diskPoints}
                series={[
                  { key: "root", label: "/", color: "#8b5cf6" },
                  { key: "opt", label: "/opt", color: "#06b6d4" },
                ]}
                unit="%"
                yDomain={[0, 100]}
                xFormat={activeRange.xFormat}
              />
            </>
          ) : (
            <>
              <Skeleton className="h-72" />
              <Skeleton className="h-72" />
              <Skeleton className="h-72" />
              <Skeleton className="h-72" />
            </>
          )}
        </div>
      </section>

      {/* Docker quick view */}
      <section>
        <h2 className="mb-2 text-lg font-medium">Docker containers</h2>
        <DockerStatsTable docker={latest.docker} stats={latest.docker_stats} />
      </section>
    </div>
  );
}
