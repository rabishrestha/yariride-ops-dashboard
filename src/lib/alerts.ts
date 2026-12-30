import fs from "node:fs";
import crypto from "node:crypto";
import { parseDiskPct, parseUsedTotal } from "./parse";
import type { MonitorResult, Snapshot } from "./types";

export type AlertSeverity = "critical" | "warning" | "resolved";
export type EmailProvider = "resend" | "brevo" | "none";

export interface AlertItem {
  key: string;
  serverId: string;
  serverName: string;
  severity: "critical" | "warning";
  title: string;
  detail: string;
}

interface AlertStateEntry {
  key: string;
  title: string;
  serverName: string;
  severity: "critical" | "warning";
  lastSentAt: number;
  firstSeenAt: number;
}

interface AlertStateFile {
  active: Record<string, AlertStateEntry>;
}

const DEFAULT_STATE_PATH = "/tmp/yariride-alert-state.json";
let memoryState: AlertStateFile = { active: {} };

export function parseRecipients(): string[] {
  const raw = process.env.ALERT_TO?.trim() ?? "";
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((e) => e.trim())
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
    ),
  );
}

export function getEmailProvider(): EmailProvider {
  if (process.env.RESEND_API_KEY?.trim()) return "resend";
  if (process.env.BREVO_API_KEY?.trim()) return "brevo";
  return "none";
}

export function getAlertFrom(): string {
  const from = process.env.ALERT_FROM?.trim();
  if (from) return from;
  return getEmailProvider() === "resend"
    ? "Yari Ride Ops <onboarding@resend.dev>"
    : "alerts@yariride.com";
}

export function getCooldownMinutes(): number {
  const raw = Number(process.env.ALERT_COOLDOWN_MINUTES ?? "60");
  return Number.isFinite(raw) && raw >= 1 ? raw : 60;
}

export function getAlertThresholds() {
  return {
    diskPct: Number(process.env.ALERT_DISK_PCT ?? "85"),
    inodePct: Number(process.env.ALERT_INODE_PCT ?? "85"),
    memPct: Number(process.env.ALERT_MEM_PCT ?? "90"),
    logMb: Number(process.env.ALERT_LOG_MB ?? "2048"),
    vitalsMb: Number(process.env.ALERT_VITALS_MB ?? "200"),
    certDays: Number(process.env.ALERT_CERT_DAYS ?? "14"),
    sshFails: Number(process.env.ALERT_SSH_FAILS ?? "100"),
    latencyMs: Number(process.env.ALERT_LATENCY_MS ?? "3000"),
  };
}

export function getAlertConfigSummary() {
  const provider = getEmailProvider();
  const recipients = parseRecipients();
  const webhookConfigured = Boolean(process.env.ALERT_WEBHOOK_URL?.trim());
  const cronSecretConfigured = Boolean(process.env.ALERT_CRON_SECRET?.trim());
  const emailConfigured = provider !== "none" && recipients.length > 0;

  return {
    configured: emailConfigured || webhookConfigured,
    emailConfigured,
    provider,
    from: getAlertFrom(),
    recipients,
    webhookConfigured,
    cronSecretConfigured,
    cooldownMinutes: getCooldownMinutes(),
    thresholds: getAlertThresholds(),
  };
}

export function verifyCronSecret(headerValue: string | null): boolean {
  const secret = process.env.ALERT_CRON_SECRET?.trim();
  if (!secret || !headerValue) return false;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim() ?? "";
  if (!provided) return false;
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

export function evaluateSnapshotAlerts(
  serverId: string,
  serverName: string,
  snapshot: Snapshot,
): AlertItem[] {
  const t = getAlertThresholds();
  const alerts: AlertItem[] = [];

  const push = (
    id: string,
    severity: "critical" | "warning",
    title: string,
    detail: string,
  ) => {
    alerts.push({
      key: `${serverId}:${id}`,
      serverId,
      serverName,
      severity,
      title,
      detail,
    });
  };

  // APIs
  const prodStatus = snapshot.api?.prod?.status?.toLowerCase();
  const prodHttp = snapshot.api?.prod?.http_status;
  if (prodStatus !== "active" || (prodHttp && prodHttp !== "200 OK")) {
    push(
      "prod-api-down",
      "critical",
      "Prod API is down",
      `Status: ${snapshot.api?.prod?.status ?? "unknown"} · HTTP: ${prodHttp ?? "—"}`,
    );
  }

  const testStatus = snapshot.api?.test?.status?.toLowerCase();
  const testHttp = snapshot.api?.test?.http_status;
  if (testStatus !== "active" || (testHttp && testHttp !== "200 OK")) {
    push(
      "test-api-down",
      "warning",
      "Test API is down",
      `Status: ${snapshot.api?.test?.status ?? "unknown"} · HTTP: ${testHttp ?? "—"}`,
    );
  }

  // Cloudflare Tunnel
  if (snapshot.cloudflared?.status?.toLowerCase() !== "active") {
    push(
      "cloudflared-down",
      "critical",
      "Cloudflare Tunnel is inactive",
      `Status: ${snapshot.cloudflared?.status ?? "unknown"}`,
    );
  }

  // Disk & Inodes
  const diskPct = parseDiskPct(snapshot.host?.disk_root ?? "").pct;
  if (diskPct >= t.diskPct) {
    push(
      "disk-root-high",
      diskPct >= 92 ? "critical" : "warning",
      `Root disk at ${diskPct.toFixed(1)}%`,
      `Usage: ${snapshot.host.disk_root}`,
    );
  }

  const inodePct = snapshot.host?.inode_root_pct ?? 0;
  if (inodePct >= t.inodePct) {
    push(
      "inode-root-high",
      "warning",
      `Root inodes at ${inodePct}%`,
      "Too many small files may prevent writes even with free disk space.",
    );
  }

  // Memory
  const memPct = parseUsedTotal(snapshot.host?.mem ?? "").pct;
  if (memPct >= t.memPct) {
    push(
      "mem-high",
      "warning",
      `Memory usage at ${memPct.toFixed(1)}%`,
      `Usage: ${snapshot.host.mem}`,
    );
  }

  // Log disk space
  const logMb = snapshot.host?.log_size_mb ?? 0;
  if (logMb >= t.logMb) {
    push(
      "log-space-high",
      "warning",
      `/var/log using ${logMb} MB`,
      "Consider vacuuming systemd journal or rotating logs.",
    );
  }

  const vitalsMb = snapshot.host?.vitals_log_mb ?? 0;
  if (vitalsMb >= t.vitalsMb) {
    push(
      "vitals-log-high",
      "warning",
      `vitals.jsonl using ${vitalsMb} MB`,
      "Consider truncating /var/log/easy-rider/vitals.jsonl.",
    );
  }

  // Failed systemd units
  const failedUnits = snapshot.host?.systemd_failed ?? [];
  if (failedUnits.length > 0) {
    push(
      "systemd-failed",
      "warning",
      `Failed systemd unit(s): ${failedUnits.join(", ")}`,
      "Inspect with: sudo systemctl status <unit>",
    );
  }

  // TLS certificates
  for (const cert of snapshot.certs ?? []) {
    if (cert.days_left < 0) {
      push(
        `cert-error:${cert.domain}`,
        "warning",
        `TLS check failed for ${cert.domain}`,
        "Could not read certificate expiry date.",
      );
    } else if (cert.days_left < t.certDays) {
      push(
        `cert-expiring:${cert.domain}`,
        cert.days_left < 7 ? "critical" : "warning",
        `TLS cert expiring in ${cert.days_left}d (${cert.domain})`,
        cert.expires ? `Expires: ${cert.expires}` : "Renew certificate soon.",
      );
    }
  }

  // SSH brute force
  const sshFails = snapshot.security?.ssh_failed_24h ?? 0;
  if (sshFails > t.sshFails) {
    const topIp = snapshot.security?.ssh_top_ips?.[0];
    push(
      "ssh-bruteforce",
      "warning",
      `High failed SSH logins (${sshFails} in 24h)`,
      topIp
        ? `Top source: ${topIp.ip} (${topIp.count} attempts)`
        : "Check fail2ban/UFW configuration.",
    );
  }

  // Edge latency
  const edgeMs = snapshot.cloudflare_latency?.prod_ttfb_ms ?? 0;
  if (edgeMs > t.latencyMs) {
    push(
      "edge-latency",
      "warning",
      `High Cloudflare edge latency (${edgeMs} ms)`,
      `Origin response: ${snapshot.api?.prod?.http_time_ms ?? "?"} ms`,
    );
  }

  return alerts;
}

export function evaluateMonitorAlerts(monitors: MonitorResult[]): AlertItem[] {
  const alerts: AlertItem[] = [];
  for (const m of monitors) {
    if (m.type !== "web") continue;
    if (m.status !== "healthy") {
      alerts.push({
        key: `monitor:${m.id}`,
        serverId: m.serverId,
        serverName: m.name,
        severity: m.status === "unreachable" ? "critical" : "warning",
        title: `${m.name} is ${m.status}`,
        detail: `${m.url} · HTTP ${m.http_status ?? "—"}${m.error ? ` · ${m.error}` : ""}`,
      });
    }
  }
  return alerts;
}

function stateFilePath(): string {
  return process.env.ALERT_STATE_FILE?.trim() || DEFAULT_STATE_PATH;
}

function loadState(): AlertStateFile {
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ stateFilePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<AlertStateFile>;
    if (parsed && typeof parsed.active === "object" && parsed.active) {
      return { active: parsed.active };
    }
  } catch {
    // Missing or unreadable file; fall back to in-memory state.
  }
  return memoryState;
}

function saveState(state: AlertStateFile) {
  memoryState = state;
  try {
    fs.writeFileSync(
      /*turbopackIgnore: true*/ stateFilePath(),
      JSON.stringify(state, null, 2),
      "utf8",
    );
  } catch {
    // Ignore on read-only filesystems; in-memory state still works per instance.
  }
}

export function getActiveAlertsFromState(): AlertStateEntry[] {
  return Object.values(loadState().active);
}

export function diffAndUpdateAlertState(currentAlerts: AlertItem[]) {
  const state = loadState();
  const now = Date.now();
  const cooldownMs = getCooldownMinutes() * 60 * 1000;

  const toNotify: AlertItem[] = [];
  const currentKeys = new Set(currentAlerts.map((a) => a.key));
  const nextActive: Record<string, AlertStateEntry> = {};

  for (const alert of currentAlerts) {
    const prev = state.active[alert.key];
    if (!prev || now - prev.lastSentAt >= cooldownMs) {
      toNotify.push(alert);
      nextActive[alert.key] = {
        key: alert.key,
        title: alert.title,
        serverName: alert.serverName,
        severity: alert.severity,
        lastSentAt: now,
        firstSeenAt: prev?.firstSeenAt ?? now,
      };
    } else {
      nextActive[alert.key] = prev;
    }
  }

  const resolved: AlertStateEntry[] = [];
  for (const [key, entry] of Object.entries(state.active)) {
    if (!currentKeys.has(key)) {
      resolved.push(entry);
    }
  }

  saveState({ active: nextActive });
  return { toNotify, resolved };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatNptTime(date = new Date()): string {
  try {
    return (
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kathmandu",
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(date) + " NPT"
    );
  } catch {
    return date.toISOString();
  }
}

export function buildAlertEmail(
  firing: AlertItem[],
  resolved: AlertStateEntry[],
): { subject: string; text: string; html: string } {
  const hasCritical = firing.some((a) => a.severity === "critical");
  const stamp = formatNptTime();

  let subject = "[Yari Ride Ops] ";
  if (firing.length > 0) {
    subject += `${hasCritical ? "CRITICAL" : "WARNING"}: ${firing.length} issue${firing.length > 1 ? "s" : ""} — ${firing[0].title}`;
  } else {
    subject += `RESOLVED: ${resolved.length} issue${resolved.length > 1 ? "s" : ""} cleared`;
  }

  const lines: string[] = [`Yari Ride Ops Alert (${stamp})`, ""];
  if (firing.length > 0) {
    lines.push("ACTIVE ISSUES:");
    for (const a of firing) {
      lines.push(`- [${a.severity.toUpperCase()}] (${a.serverName}) ${a.title}`);
      lines.push(`  ${a.detail}`);
    }
    lines.push("");
  }
  if (resolved.length > 0) {
    lines.push("RESOLVED:");
    for (const r of resolved) {
      lines.push(`- [OK] (${r.serverName}) ${r.title}`);
    }
    lines.push("");
  }

  const dashboardUrl = process.env.DASHBOARD_URL?.trim();
  if (dashboardUrl) {
    lines.push(`Dashboard: ${dashboardUrl}`);
  }

  const firingHtml = firing
    .map((a) => {
      const color = a.severity === "critical" ? "#dc2626" : "#d97706";
      return `<li style="margin-bottom:10px;">
        <span style="color:${color};font-weight:600;">[${escapeHtml(a.severity.toUpperCase())}]</span>
        <strong>${escapeHtml(a.serverName)}</strong> — ${escapeHtml(a.title)}<br/>
        <span style="color:#4b5563;font-size:13px;">${escapeHtml(a.detail)}</span>
      </li>`;
    })
    .join("");

  const resolvedHtml = resolved
    .map(
      (r) =>
        `<li style="margin-bottom:6px;">
          <span style="color:#059669;font-weight:600;">[RESOLVED]</span>
          <strong>${escapeHtml(r.serverName)}</strong> — ${escapeHtml(r.title)}
        </li>`,
    )
    .join("");

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;padding:16px;color:#111827;">
      <h2 style="margin:0 0 4px;">Yari Ride Ops Alert</h2>
      <p style="margin:0 0 16px;color:#6b7280;font-size:13px;">${escapeHtml(stamp)}</p>
      ${firing.length > 0 ? `<h3 style="margin:12px 0 8px;font-size:14px;">Active Issues</h3><ul style="padding-left:18px;margin:0;">${firingHtml}</ul>` : ""}
      ${resolved.length > 0 ? `<h3 style="margin:16px 0 8px;font-size:14px;">Resolved</h3><ul style="padding-left:18px;margin:0;">${resolvedHtml}</ul>` : ""}
      ${dashboardUrl ? `<p style="margin-top:20px;"><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:8px 14px;background:#111827;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;">Open Dashboard</a></p>` : ""}
    </div>
  `;

  return { subject, text: lines.join("\n"), html };
}

export async function sendAlertNotifications(payload: {
  subject: string;
  text: string;
  html: string;
}): Promise<{ ok: boolean; channels: string[]; errors: string[] }> {
  const provider = getEmailProvider();
  const recipients = parseRecipients();
  const from = getAlertFrom();
  const webhookUrl = process.env.ALERT_WEBHOOK_URL?.trim();

  const channels: string[] = [];
  const errors: string[] = [];

  if (provider === "resend" && recipients.length > 0) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
        },
        body: JSON.stringify({
          from,
          to: recipients,
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        errors.push(`Resend HTTP ${res.status}: ${await res.text()}`);
      } else {
        channels.push(`resend (${recipients.length} recipient${recipients.length > 1 ? "s" : ""})`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "Resend request failed");
    }
  } else if (provider === "brevo" && recipients.length > 0) {
    const emailMatch = from.match(/<([^>]+)>/);
    const senderEmail = emailMatch ? emailMatch[1] : from;
    const senderName = emailMatch
      ? from.replace(/<[^>]+>/, "").trim() || "Yari Ride Ops"
      : "Yari Ride Ops";

    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": process.env.BREVO_API_KEY!.trim(),
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: recipients.map((email) => ({ email })),
          subject: payload.subject,
          textContent: payload.text,
          htmlContent: payload.html,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        errors.push(`Brevo HTTP ${res.status}: ${await res.text()}`);
      } else {
        channels.push(`brevo (${recipients.length} recipient${recipients.length > 1 ? "s" : ""})`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "Brevo request failed");
    }
  }

  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: payload.text,
          content: payload.text.slice(0, 1900), // Discord compatibility
          subject: payload.subject,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        errors.push(`Webhook HTTP ${res.status}`);
      } else {
        channels.push("webhook");
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "Webhook request failed");
    }
  }

  if (channels.length === 0 && errors.length === 0) {
    errors.push(
      "No alert channel configured. Set RESEND_API_KEY (or BREVO_API_KEY) + ALERT_TO, or ALERT_WEBHOOK_URL.",
    );
  }

  return { ok: channels.length > 0 && errors.length === 0, channels, errors };
}
