"use client";

import { useEffect, useState } from "react";
import { Bell, Check, Copy, Mail, RefreshCw, Send } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fetcher } from "@/lib/fetcher";

interface AlertSummary {
  configured: boolean;
  emailConfigured: boolean;
  provider: "resend" | "brevo" | "none";
  from: string;
  recipients: string[];
  webhookConfigured: boolean;
  cronSecretConfigured: boolean;
  cooldownMinutes: number;
  activeAlerts: {
    key: string;
    title: string;
    serverName: string;
    severity: "critical" | "warning";
  }[];
}

export function AlertsCard() {
  const [summary, setSummary] = useState<AlertSummary | null>(null);
  const [testing, setTesting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [copiedCron, setCopiedCron] = useState(false);

  const loadSummary = () => {
    fetcher<AlertSummary>("/api/alerts")
      .then((res) => setSummary(res))
      .catch(() => {});
  };

  useEffect(() => {
    loadSummary();
  }, []);

  async function handleTestEmail() {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/alerts/test", { method: "POST" });
      const data = await res.json();
      if (data.ok) {
        setFeedback({
          ok: true,
          text: `Test alert sent via ${data.channels?.join(", ")}.`,
        });
      } else {
        setFeedback({
          ok: false,
          text: data.errors?.join(" · ") || "Failed to send test alert.",
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "Request failed.",
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleCheckNow() {
    setChecking(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/alerts/check", { method: "POST" });
      const data = await res.json();
      const notifMsg = data.notification
        ? data.notification.ok
          ? ` Sent via ${data.notification.channels.join(", ")}.`
          : ` Notify error: ${data.notification.errors.join(" · ")}.`
        : "";
      setFeedback({
        ok: !data.notification || data.notification.ok,
        text: `Checked: ${data.active_count} active, ${data.notified_count} newly notified, ${data.resolved_count} resolved.${notifMsg}`,
      });
      loadSummary();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "Check failed.",
      });
    } finally {
      setChecking(false);
    }
  }

  const cronCmd =
    '*/5 * * * * curl -fsS -H "Authorization: Bearer YOUR_ALERT_CRON_SECRET" https://YOUR-DASHBOARD-DOMAIN/api/alerts/check > /dev/null';

  async function copyCron() {
    try {
      await navigator.clipboard.writeText(cronCmd);
      setCopiedCron(true);
      setTimeout(() => setCopiedCron(false), 1500);
    } catch {
      // Clipboard may be unavailable
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Bell className="h-4 w-4 text-muted-foreground" />
          Email &amp; Webhook Alerts
        </CardTitle>
        <Badge variant={summary?.configured ? "default" : "secondary"}>
          {summary?.configured
            ? summary.emailConfigured
              ? `${summary.provider} · ${summary.recipients.length} recipient${summary.recipients.length > 1 ? "s" : ""}`
              : "webhook active"
            : "not configured"}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-4 text-sm">
        {summary && !summary.configured ? (
          <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground space-y-1.5">
            <p className="font-medium text-foreground">
              Add email recipients in your environment variables
            </p>
            <p>
              Supports 1 or many comma-separated addresses via{" "}
              <code className="rounded bg-muted px-1">RESEND_API_KEY</code> (or{" "}
              <code className="rounded bg-muted px-1">BREVO_API_KEY</code>) +{" "}
              <code className="rounded bg-muted px-1">ALERT_TO</code> +{" "}
              <code className="rounded bg-muted px-1">ALERT_FROM</code>.
            </p>
          </div>
        ) : (
          summary && (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <Mail className="h-3.5 w-3.5" />
                <span>
                  Recipients:{" "}
                  <span className="font-mono text-foreground">
                    {summary.recipients.length > 0
                      ? summary.recipients.join(", ")
                      : "(webhook only)"}
                  </span>
                </span>
              </div>
              <div className="text-muted-foreground">
                Cooldown: {summary.cooldownMinutes} min (sends recovery email
                when issues resolve)
              </div>
            </div>
          )
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleCheckNow}
            disabled={checking}
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`}
            />
            {checking ? "Checking..." : "Run check now"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleTestEmail}
            disabled={testing || !summary?.configured}
          >
            <Send className="mr-1.5 h-3.5 w-3.5" />
            {testing ? "Sending..." : "Send test email"}
          </Button>
        </div>

        {feedback && (
          <div
            className={`rounded-md border px-3 py-2 text-xs ${
              feedback.ok
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-destructive/40 bg-destructive/10 text-destructive"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {summary && summary.activeAlerts.length > 0 && (
          <div className="space-y-1.5 border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground">
              Currently active (tracked in cooldown)
            </p>
            <div className="space-y-1">
              {summary.activeAlerts.map((a) => (
                <div
                  key={a.key}
                  className="flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs"
                >
                  <span>
                    <strong>{a.serverName}</strong> — {a.title}
                  </span>
                  <Badge
                    variant={
                      a.severity === "critical" ? "destructive" : "secondary"
                    }
                    className="text-[10px]"
                  >
                    {a.severity}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
          <div className="flex items-center justify-between">
            <span>Schedule automated checks every 5 min (cron / UptimeRobot):</span>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={copyCron}
              title="Copy cron line"
              aria-label="Copy cron line"
            >
              {copiedCron ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
          <code className="block break-all rounded bg-muted p-2 font-mono text-[11px]">
            {cronCmd}
          </code>
        </div>
      </CardContent>
    </Card>
  );
}
