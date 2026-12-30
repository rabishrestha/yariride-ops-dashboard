"use client";

import { CheckCircle2, Globe, RefreshCw, XCircle, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMonitors } from "@/lib/hooks";

export function WebMonitorsCard({ compact = false }: { compact?: boolean }) {
  const { data, isLoading, isValidating, mutate } = useMonitors("web");
  const monitors = data?.monitors ?? [];

  if (isLoading && !data) {
    return <Skeleton className={compact ? "h-28 w-full" : "h-40 w-full"} />;
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Globe className="h-4 w-4 text-muted-foreground" />
          Web Applications
        </CardTitle>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => mutate()}
          disabled={isValidating}
          aria-label="Refresh web application checks"
        >
          <RefreshCw
            className={`h-4 w-4 ${isValidating ? "animate-spin" : ""}`}
          />
        </Button>
      </CardHeader>

      <CardContent className="space-y-3">
        {monitors.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">
              No web apps configured yet
            </p>
            <p className="mt-1 text-xs">
              Add{" "}
              <code className="rounded bg-muted px-1">
                FLUTTER_WEB_URL=https://your-app.yariride.com
              </code>{" "}
              (or <code className="rounded bg-muted px-1">MONITORS_CONFIG</code>)
              to your environment variables and restart to monitor your Flutter
              web app continuously.
            </p>
          </div>
        ) : (
          <div
            className={
              compact
                ? "grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
                : "grid grid-cols-1 gap-3 md:grid-cols-2"
            }
          >
            {monitors.map((m) => {
              const healthy = m.status === "healthy";
              const degraded = m.status === "degraded";
              return (
                <div
                  key={m.id}
                  className="rounded-lg border p-3 text-sm space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium">
                        {healthy ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                        ) : degraded ? (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-red-500" />
                        )}
                        <span className="truncate">{m.name}</span>
                      </div>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {m.url}
                      </p>
                    </div>
                    <Badge
                      variant={
                        healthy
                          ? "default"
                          : degraded
                            ? "secondary"
                            : "destructive"
                      }
                    >
                      {m.status}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>HTTP {m.http_status ?? "—"}</span>
                    <span>{m.elapsed_ms} ms</span>
                    {m.flutter_detected && (
                      <Badge variant="outline" className="text-[10px]">
                        Flutter Web
                      </Badge>
                    )}
                    {typeof m.body_bytes === "number" && !compact && (
                      <span>{(m.body_bytes / 1024).toFixed(1)} KB</span>
                    )}
                    {!compact && (
                      <span>
                        at {new Date(m.checked_at).toLocaleTimeString()}
                      </span>
                    )}
                  </div>

                  {!compact && m.title && (
                    <div className="text-xs text-muted-foreground">
                      Title: <span className="text-foreground">{m.title}</span>
                    </div>
                  )}

                  {m.error && (
                    <p className="text-xs text-red-500">{m.error}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
