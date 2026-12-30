"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Copy, HardDrive } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { HostMetrics } from "@/lib/types";

interface Suggestion {
  id: string;
  label: string;
  command: string;
  note?: string;
}

function formatMb(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb} MB`;
}

export function LogSpaceWarning({
  host,
  showHousekeepingLink = true,
}: {
  host: HostMetrics;
  showHousekeepingLink?: boolean;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const varLogMb = host.log_size_mb ?? 0;
  const journalMb = host.journal_size_mb ?? 0;
  const vitalsMb = host.vitals_log_mb ?? 0;

  const isCritical = varLogMb >= 2048 || vitalsMb >= 200;
  const isWarning =
    !isCritical && (varLogMb >= 1024 || journalMb >= 500 || vitalsMb >= 50);

  if (!isCritical && !isWarning) return null;

  const suggestions: Suggestion[] = [
    {
      id: "inspect-logs",
      label: "Check which folder is using space",
      command: "sudo du -xhd 1 /var/log | sort -hr | head -n 15",
    },
  ];

  if (journalMb >= 400 || varLogMb >= 1024) {
    suggestions.push({
      id: "vacuum-journal",
      label: "Trim systemd journal down to 200 MB",
      command: "sudo journalctl --vacuum-size=200M",
      note: "To cap it permanently, set SystemMaxUse=200M in /etc/systemd/journald.conf and run: sudo systemctl restart systemd-journald",
    });
  }

  if (vitalsMb >= 50) {
    suggestions.push({
      id: "truncate-vitals",
      label: "Reset vitals.jsonl history log",
      command: "sudo truncate -s 0 /var/log/easy-rider/vitals.jsonl",
      note: "Charts will temporarily restart from the next 5-minute cron snapshot.",
    });
  }

  async function copy(id: string, cmd: string) {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
  }

  const parts: string[] = [];
  if (varLogMb > 0) parts.push(`/var/log: ${formatMb(varLogMb)}`);
  if (journalMb > 0) parts.push(`journal: ${formatMb(journalMb)}`);
  if (vitalsMb > 0) parts.push(`vitals.jsonl: ${formatMb(vitalsMb)}`);

  return (
    <Card
      className={
        isCritical
          ? "border-red-500/50 bg-red-500/5"
          : "border-amber-500/50 bg-amber-500/5"
      }
    >
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            {isCritical ? (
              <AlertTriangle className="h-4 w-4 text-red-500" />
            ) : (
              <HardDrive className="h-4 w-4 text-amber-500" />
            )}
            {isCritical ? "High log disk usage" : "Log disk usage growing"}
          </CardTitle>
          <p className="font-mono text-xs text-muted-foreground">
            {parts.join(" · ")}
          </p>
        </div>
        <Badge variant={isCritical ? "destructive" : "secondary"}>
          {isCritical ? "critical" : "warning"}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-2.5 text-xs">
        <p className="text-muted-foreground">
          Suggested steps to safely reclaim disk space:
        </p>

        <div className="space-y-2">
          {suggestions.map((s) => (
            <div
              key={s.id}
              className="rounded-md border bg-background/80 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">{s.label}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => copy(s.id, s.command)}
                  title="Copy command"
                  aria-label="Copy command"
                >
                  {copiedId === s.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
              <code className="block break-all rounded bg-muted px-2 py-1 font-mono text-[11px]">
                {s.command}
              </code>
              {s.note && (
                <p className="text-[11px] text-muted-foreground">{s.note}</p>
              )}
            </div>
          ))}
        </div>

        {showHousekeepingLink && (
          <p className="pt-1 text-muted-foreground">
            You can also review maintenance actions on the{" "}
            <Link href="/housekeeping" className="underline text-foreground">
              Housekeeping &amp; Control
            </Link>{" "}
            page.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
