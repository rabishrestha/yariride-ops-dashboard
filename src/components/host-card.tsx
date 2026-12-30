import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { parseDiskPct, parseUsedTotal } from "@/lib/parse";
import type { HostMetrics } from "@/lib/types";

function barColor(pct: number): string {
  if (pct >= 85) return "bg-red-500";
  if (pct >= 70) return "bg-amber-500";
  return "bg-emerald-500";
}

function MeterRow({
  label,
  value,
  pct,
}: {
  label: string;
  value: string;
  pct?: number;
}) {
  const clamped =
    typeof pct === "number" && Number.isFinite(pct)
      ? Math.max(0, Math.min(100, pct))
      : undefined;

  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-right font-mono text-xs">{value}</span>
      </div>
      {clamped !== undefined && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all ${barColor(clamped)}`}
            style={{ width: `${clamped}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function HostCard({ host }: { host: HostMetrics }) {
  const mem = parseUsedTotal(host.mem);
  const swap = parseUsedTotal(host.swap);
  const diskRoot = parseDiskPct(host.disk_root);
  const diskOpt = parseDiskPct(host.disk_opt);
  const hasFailedUnits = (host.systemd_failed?.length ?? 0) > 0;
  const hasUpdates = (host.updates_pending ?? 0) > 0;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-sm font-medium">Host</CardTitle>
        <div className="flex flex-wrap justify-end gap-1.5">
          {host.reboot_required && (
            <Badge variant="destructive" className="text-[10px]">
              Reboot required
            </Badge>
          )}
          {hasFailedUnits && (
            <Badge variant="destructive" className="text-[10px]">
              {host.systemd_failed?.length} failed unit
              {(host.systemd_failed?.length ?? 0) > 1 ? "s" : ""}
            </Badge>
          )}
          {hasUpdates && (
            <Badge variant="secondary" className="text-[10px]">
              {host.updates_pending} updates
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5 text-sm">
        <MeterRow label="Uptime" value={host.uptime} />
        {typeof host.cpu_pct === "number" && (
          <MeterRow
            label={`CPU${host.cpu_cores ? ` (${host.cpu_cores} cores)` : ""}`}
            value={`${host.cpu_pct.toFixed(1)}%${
              typeof host.io_wait_pct === "number"
                ? ` · iowait ${host.io_wait_pct.toFixed(1)}%`
                : ""
            }`}
            pct={host.cpu_pct}
          />
        )}
        <MeterRow label="Load (1/5/15)" value={host.load} />
        <MeterRow label="Memory" value={host.mem} pct={mem.pct} />
        <MeterRow label="Swap" value={host.swap} pct={swap.pct} />
        <MeterRow label="Disk /" value={host.disk_root} pct={diskRoot.pct} />
        <MeterRow label="Disk /opt" value={host.disk_opt} pct={diskOpt.pct} />
        {typeof host.inode_root_pct === "number" && (
          <MeterRow
            label="Inodes /"
            value={`${host.inode_root_pct}%`}
            pct={host.inode_root_pct}
          />
        )}
        {(typeof host.log_size_mb === "number" ||
          typeof host.journal_size_mb === "number" ||
          typeof host.vitals_log_mb === "number") && (
          <MeterRow
            label="Logs (/var/log · journal · vitals)"
            value={`${host.log_size_mb ?? "?"} · ${host.journal_size_mb ?? "?"} · ${host.vitals_log_mb ?? "?"} MB`}
          />
        )}
        {(typeof host.net_rx_mb === "number" ||
          typeof host.net_tx_mb === "number") && (
          <MeterRow
            label="Network totals (RX / TX)"
            value={`${host.net_rx_mb ?? 0} MB / ${host.net_tx_mb ?? 0} MB`}
          />
        )}
        {hasFailedUnits && (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
            Failed: {host.systemd_failed?.join(", ")}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
