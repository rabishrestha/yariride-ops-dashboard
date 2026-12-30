"use client";
import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  FileWarning,
  Play,
  RotateCw,
  Terminal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useLatest } from "@/lib/hooks";
import { useSelectedServer } from "@/components/server-context";
import { LogSpaceWarning } from "@/components/log-space-warning";
import { AlertsCard } from "@/components/alerts-card";
import { fetcher } from "@/lib/fetcher";
import type {
  ActionMode,
  OpsActionDefinition,
  OpsActionResult,
} from "@/lib/types";

interface ActionsPayload {
  mode: ActionMode;
  actions: OpsActionDefinition[];
}

const CATEGORY_LABELS: Record<OpsActionDefinition["category"], string> = {
  diagnostics: "Diagnostics (read-only)",
  maintenance: "Maintenance",
  services: "Service Controls",
};

const MODE_LABELS: Record<ActionMode, { label: string; variant: "default" | "secondary" }> = {
  "live-local": { label: "Live control (local)", variant: "default" },
  "live-remote": { label: "Live control (remote API)", variant: "default" },
  preview: { label: "Preview mode (manual commands)", variant: "secondary" },
};

export default function HousekeepingPage() {
  const { data: latest } = useLatest();
  const { activeServerId } = useSelectedServer();
  const [actionsData, setActionsData] = useState<ActionsPayload | null>(null);
  const [pending, setPending] = useState<OpsActionDefinition | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<OpsActionResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetcher<ActionsPayload>("/api/actions")
      .then((res) => {
        if (!cancelled) setActionsData(res);
      })
      .catch(() => {
        // Leave null if offline
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function executeAction(action: OpsActionDefinition) {
    setPending(null);
    setRunningId(action.id);
    try {
      const res = await fetch("/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: action.id, server: activeServerId }),
      });
      const result = (await res.json()) as OpsActionResult;
      setLastResult(result);
    } catch (err) {
      setLastResult({
        ok: false,
        mode: actionsData?.mode ?? "preview",
        action: action.id,
        error: err instanceof Error ? err.message : "Request failed",
        executed_at: new Date().toISOString(),
      });
    } finally {
      setRunningId(null);
    }
  }

  async function copyCommand(id: string, command: string) {
    try {
      await navigator.clipboard.writeText(command);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
  }

  const mode = actionsData?.mode ?? "preview";
  const actions = actionsData?.actions ?? [];
  const categories: OpsActionDefinition["category"][] = [
    "diagnostics",
    "maintenance",
    "services",
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Housekeeping & Control</h1>
          <p className="text-sm text-muted-foreground">
            Live disk usage and allowlisted VPS operations.
          </p>
        </div>
        <Badge variant={MODE_LABELS[mode].variant}>
          {MODE_LABELS[mode].label}
        </Badge>
      </header>

      {/* Live storage & log usage */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Current disk & log usage</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
          <div>
            <div className="text-xs text-muted-foreground">Root (/)</div>
            <div className="font-mono text-sm font-medium">
              {latest?.host.disk_root ?? "—"}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">/opt</div>
            <div className="font-mono text-sm font-medium">
              {latest?.host.disk_opt ?? "—"}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">/var/log</div>
            <div className="font-mono text-sm font-medium">
              {typeof latest?.host.log_size_mb === "number"
                ? `${latest.host.log_size_mb} MB`
                : "Deploy vitals.sh v8"}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">/var/log/journal</div>
            <div className="font-mono text-sm font-medium">
              {typeof latest?.host.journal_size_mb === "number"
                ? `${latest.host.journal_size_mb} MB`
                : "—"}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">vitals.jsonl</div>
            <div className="font-mono text-sm font-medium">
              {typeof latest?.host.vitals_log_mb === "number"
                ? `${latest.host.vitals_log_mb} MB`
                : "Deploy vitals.sh v8"}
            </div>
          </div>
        </CardContent>
      </Card>

      {latest?.host && (
        <LogSpaceWarning host={latest.host} showHousekeepingLink={false} />
      )}

      <AlertsCard />

      {mode === "preview" && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="pt-4 text-xs text-muted-foreground">
            Running in <strong className="text-foreground">preview mode</strong>{" "}
            — buttons show the exact command without executing on the server. To
            enable one-click execution, set{" "}
            <code className="rounded bg-muted px-1">OPS_ACTIONS_ENABLED=true</code>{" "}
            (when hosted directly on the VPS) or{" "}
            <code className="rounded bg-muted px-1">CONTROL_API_URL</code> +{" "}
            <code className="rounded bg-muted px-1">CONTROL_API_KEY</code> (when
            hosted remotely).
          </CardContent>
        </Card>
      )}

      {/* Last execution output */}
      {lastResult && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Terminal className="h-4 w-4" />
              Output — <code className="font-mono">{lastResult.action}</code>
            </CardTitle>
            <Badge variant={lastResult.ok ? "default" : "destructive"}>
              {lastResult.ok
                ? "success"
                : lastResult.mode === "preview"
                  ? "preview"
                  : `failed (${lastResult.exit_code ?? "err"})`}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-2">
            {lastResult.error && (
              <p className="text-xs text-red-500">{lastResult.error}</p>
            )}
            {lastResult.output && (
              <pre className="max-h-64 overflow-auto rounded bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                {lastResult.output}
              </pre>
            )}
          </CardContent>
        </Card>
      )}

      {/* Action groups */}
      {categories.map((cat) => {
        const group = actions.filter((a) => a.category === cat);
        if (group.length === 0) return null;
        return (
          <section key={cat} className="space-y-3">
            <h2 className="text-base font-medium">{CATEGORY_LABELS[cat]}</h2>
            <div className="grid gap-4 md:grid-cols-3">
              {group.map((a) => {
                const isRunning = runningId === a.id;
                return (
                  <Card key={a.id} className="flex flex-col">
                    <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0 pb-2">
                      <CardTitle className="text-sm">{a.label}</CardTitle>
                      <Badge
                        variant={
                          a.risk === "high"
                            ? "destructive"
                            : a.risk === "moderate"
                              ? "secondary"
                              : "outline"
                        }
                        className="text-[10px]"
                      >
                        {a.risk}
                      </Badge>
                    </CardHeader>
                    <CardContent className="flex flex-1 flex-col justify-between gap-3 text-sm">
                      <div className="space-y-2">
                        <p className="text-xs text-muted-foreground">
                          {a.description}
                        </p>
                        <code className="block break-all rounded bg-muted p-2 text-[11px]">
                          {a.command}
                        </code>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant={a.risk === "high" ? "destructive" : "outline"}
                          size="sm"
                          onClick={() =>
                            a.risk === "safe" && mode !== "preview"
                              ? executeAction(a)
                              : setPending(a)
                          }
                          disabled={isRunning}
                          className="flex-1"
                        >
                          {cat === "maintenance" ? (
                            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                          ) : (
                            <Play className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          {isRunning ? "Running..." : mode === "preview" ? "Preview" : "Run"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => copyCommand(a.id, a.command)}
                          title="Copy command"
                          aria-label="Copy command"
                        >
                          {copiedId === a.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Manual runbook</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            <FileWarning className="mr-1 inline h-4 w-4" /> Log rotation and truncation:
          </p>
          <pre className="overflow-x-auto rounded bg-muted p-3 text-xs">
{`sudo logrotate -f /etc/logrotate.d/yarri
sudo truncate -s 0 /var/log/easy-rider/vitals.jsonl`}
          </pre>
          <p>
            <RotateCw className="mr-1 inline h-4 w-4" /> Docker cleanup (safe — keeps volumes):
          </p>
          <pre className="overflow-x-auto rounded bg-muted p-3 text-xs">
{`docker system df
docker system prune -f`}
          </pre>
        </CardContent>
      </Card>

      <AlertDialog open={!!pending} onOpenChange={() => setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {mode === "preview" ? "Preview" : "Run"} “{pending?.label}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Command:
              <code className="mt-2 block break-all rounded bg-muted p-2 text-xs">
                {pending?.command}
              </code>
              {pending?.risk === "high" && (
                <span className="mt-2 block text-xs text-red-500">
                  Warning: this action may cause brief service downtime.
                </span>
              )}
              {mode === "preview" && (
                <span className="mt-2 block text-xs">
                  Preview mode is active, so this will only display the command
                  and setup hint without executing anything.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pending) executeAction(pending);
              }}
            >
              {mode === "preview" ? "Show command" : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
