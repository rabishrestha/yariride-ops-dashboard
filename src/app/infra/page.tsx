"use client";
import { useLatest } from "@/lib/hooks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DockerStatsTable } from "@/components/docker-stats-table";
import { CertsCard } from "@/components/certs-card";
import { TopProcsCard } from "@/components/top-procs-card";
import { LogSpaceWarning } from "@/components/log-space-warning";
import { Skeleton } from "@/components/ui/skeleton";

export default function InfraPage() {
  const { data, error, isLoading } = useLatest();

  if (error) return <p className="text-red-500">Failed: {(error as Error).message}</p>;
  if (isLoading || !data) return <Skeleton className="h-64" />;

  const { docker, docker_stats, infra, cloudflared, cloudflare_latency, certs, host } = data;

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Cloudflare Tunnel</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Status</span>
              <span className="font-medium">{cloudflared?.status}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Connections</span>
              <span className="font-mono">{cloudflared?.connections}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Protocol</span>
              <span className="font-mono">{cloudflared?.protocol}</span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Postgres</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Connections</span>
              <span className="font-mono">{infra?.postgres?.active_conns}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">ride DB</span>
              <span className="font-mono">{infra?.postgres?.size_ride}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">test DB</span>
              <span className="font-mono">{infra?.postgres?.size_test}</span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Redis & RabbitMQ</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Redis prod</span>
              <span className="font-mono">
                {infra?.redis_prod?.keys} keys · {infra?.redis_prod?.mem}
              </span>
            </div>
            {infra?.redis_test && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Redis test</span>
                <span className="font-mono">
                  {infra.redis_test.keys} keys · {infra.redis_test.mem}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">RabbitMQ</span>
              <span className="font-mono truncate max-w-[160px]" title={infra?.rabbitmq}>
                {infra?.rabbitmq}
              </span>
            </div>
          </CardContent>
        </Card>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Cloudflare edge latency</CardTitle>
          </CardHeader>
          <CardContent className="flex gap-8 text-sm">
            <div>
              <div className="text-muted-foreground">Prod TTFB</div>
              <div className="text-2xl font-semibold">
                {cloudflare_latency?.prod_ttfb_ms ?? "?"} ms
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Test TTFB</div>
              <div className="text-2xl font-semibold">
                {cloudflare_latency?.test_ttfb_ms ?? "?"} ms
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Storage & Logs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Root (/)</span>
              <span className="font-mono text-xs">{host.disk_root}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">/opt</span>
              <span className="font-mono text-xs">{host.disk_opt}</span>
            </div>
            {typeof host.inode_root_pct === "number" && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Inodes (/)</span>
                <span className="font-mono text-xs">{host.inode_root_pct}%</span>
              </div>
            )}
            {typeof host.log_size_mb === "number" && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">/var/log</span>
                <span className="font-mono text-xs">{host.log_size_mb} MB</span>
              </div>
            )}
            {typeof host.journal_size_mb === "number" && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">/var/log/journal</span>
                <span className="font-mono text-xs">{host.journal_size_mb} MB</span>
              </div>
            )}
            {typeof host.vitals_log_mb === "number" && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">vitals.jsonl</span>
                <span className="font-mono text-xs">{host.vitals_log_mb} MB</span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <LogSpaceWarning host={host} />

      {(certs?.length || host.top_procs?.length) ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <CertsCard certs={certs} />
          <TopProcsCard procs={host.top_procs} />
        </section>
      ) : null}

      <section>
        <h2 className="mb-2 text-lg font-medium">Docker containers</h2>
        <DockerStatsTable docker={docker} stats={docker_stats} />
      </section>
    </div>
  );
}
