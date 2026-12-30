import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { SecurityMetrics } from "@/lib/types";

const SAFE_PORTS = new Set(["22", "80", "443", "8080"]);

export function SecurityCard({ security }: { security: SecurityMetrics }) {
  const warn = security.ssh_failed_24h > 20;
  const ports = security.listening_ports
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">Security — last 24h</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">SSH failed logins</span>
          <span className={warn ? "font-semibold text-red-500" : "font-semibold"}>
            {security.ssh_failed_24h}
          </span>
        </div>

        {security.ufw_status && security.ufw_status !== "unknown" && (
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">UFW firewall</span>
            <Badge
              variant={
                security.ufw_status === "active" ? "default" : "destructive"
              }
            >
              {security.ufw_status}
            </Badge>
          </div>
        )}

        {typeof security.fail2ban_banned === "number" && (
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Fail2ban banned (sshd)</span>
            <span className="font-mono text-xs font-semibold">
              {security.fail2ban_banned}
            </span>
          </div>
        )}

        {typeof security.active_sessions === "number" && (
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Active SSH sessions</span>
            <span className="font-mono text-xs font-semibold">
              {security.active_sessions}
            </span>
          </div>
        )}

        <div className="space-y-1">
          <span className="text-muted-foreground">Listening ports</span>
          <div className="flex flex-wrap gap-1">
            {ports.map((p) => {
              const unexpected = !SAFE_PORTS.has(p);
              return (
                <span
                  key={p}
                  className={`rounded px-1.5 py-0.5 font-mono text-xs ${
                    unexpected
                      ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                      : "bg-muted"
                  }`}
                >
                  {p}
                </span>
              );
            })}
          </div>
        </div>

        {security.ssh_top_ips && security.ssh_top_ips.length > 0 && (
          <div className="space-y-1.5 pt-1 border-t">
            <span className="text-xs font-medium text-muted-foreground">
              Top failed SSH source IPs (24h)
            </span>
            <div className="space-y-1">
              {security.ssh_top_ips.map((entry) => (
                <div
                  key={entry.ip}
                  className="flex items-center justify-between font-mono text-xs"
                >
                  <span>{entry.ip}</span>
                  <span className="text-red-500">{entry.count} attempts</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
