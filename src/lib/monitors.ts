import type { MonitorConfig, MonitorResult } from "./types";

const DEFAULT_TIMEOUT_MS = 8000;
const MAX_BODY_READ_BYTES = 65_536;

interface RawMonitorEntry {
  id?: string;
  name?: string;
  url?: string;
  type?: string;
  serverId?: string;
  expectedText?: string;
}

export function isFlutterWebConfigured(): boolean {
  if (process.env.FLUTTER_WEB_URL?.trim()) return true;
  const monitors = getMonitors();
  return monitors.some((m) => m.type === "web");
}

export function getMonitors(): MonitorConfig[] {
  const rawConfig = process.env.MONITORS_CONFIG?.trim();
  if (rawConfig) {
    try {
      const parsed = JSON.parse(rawConfig) as RawMonitorEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const list = parsed
          .map((entry): MonitorConfig | null => {
            const id = entry.id?.trim();
            const name = entry.name?.trim() || id;
            const url = entry.url?.trim();
            const type =
              entry.type === "web" || entry.type === "json-health"
                ? entry.type
                : "web";

            if (!id || !name || !url) return null;
            if (!url.startsWith("http://") && !url.startsWith("https://")) {
              return null;
            }
            return {
              id,
              name,
              url,
              type,
              serverId: entry.serverId?.trim() || "primary",
              expectedText: entry.expectedText?.trim() || undefined,
            };
          })
          .filter((item): item is MonitorConfig => item !== null);

        if (list.length > 0) {
          return list;
        }
      }
    } catch {
      // Fall back to default monitors if MONITORS_CONFIG is invalid JSON.
    }
  }

  const defaults: MonitorConfig[] = [
    {
      id: "prod-api",
      name: "Prod API",
      url: "https://api.yariride.com/health",
      type: "json-health",
      serverId: "primary",
    },
    {
      id: "test-api",
      name: "Test API",
      url: "https://api-test.yariride.com/health",
      type: "json-health",
      serverId: "primary",
    },
  ];

  const flutterUrl = process.env.FLUTTER_WEB_URL?.trim();
  if (
    flutterUrl &&
    (flutterUrl.startsWith("http://") || flutterUrl.startsWith("https://"))
  ) {
    defaults.push({
      id: "flutter-web",
      name: process.env.FLUTTER_WEB_NAME?.trim() || "Flutter Web App",
      url: flutterUrl,
      type: "web",
      serverId: "primary",
      expectedText: process.env.FLUTTER_WEB_EXPECTED_TEXT?.trim() || undefined,
    });
  }

  return defaults;
}

function extractHtmlTitle(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = match?.[1]?.trim();
  return title ? title.slice(0, 120) : undefined;
}

function detectFlutterSignals(html: string): boolean {
  return /flutter_bootstrap\.js|main\.dart\.js|flutter\.js|_flutter\.loader|name="generator"\s+content="flutter/i.test(
    html,
  );
}

export async function probeMonitor(
  monitor: MonitorConfig,
): Promise<MonitorResult> {
  const start = Date.now();
  const checkedAt = new Date().toISOString();

  try {
    const res = await fetch(monitor.url, {
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    const elapsed = Date.now() - start;
    const contentType = res.headers.get("content-type") ?? undefined;

    if (!res.ok) {
      return {
        id: monitor.id,
        name: monitor.name,
        url: monitor.url,
        type: monitor.type,
        serverId: monitor.serverId,
        status: "unreachable",
        http_status: res.status,
        elapsed_ms: elapsed,
        checked_at: checkedAt,
        content_type: contentType,
        error: `HTTP ${res.status}`,
      };
    }

    if (monitor.type === "json-health") {
      const body = await res.json();
      const rawStatus =
        typeof body?.status === "string" ? body.status : "healthy";
      return {
        id: monitor.id,
        name: monitor.name,
        url: monitor.url,
        type: monitor.type,
        serverId: monitor.serverId,
        status: rawStatus,
        http_status: res.status,
        elapsed_ms: elapsed,
        checked_at: checkedAt,
        content_type: contentType,
        version: typeof body?.version === "string" ? body.version : undefined,
        uptime: typeof body?.uptime === "number" ? body.uptime : undefined,
        summary: body?.summary,
      };
    }

    const rawText = await res.text();
    const snippet = rawText.slice(0, MAX_BODY_READ_BYTES);
    const title = extractHtmlTitle(snippet);
    const flutterDetected = detectFlutterSignals(snippet);
    const expectedMatched = monitor.expectedText
      ? snippet.toLowerCase().includes(monitor.expectedText.toLowerCase())
      : undefined;

    const status =
      expectedMatched === false
        ? "degraded"
        : "healthy";

    return {
      id: monitor.id,
      name: monitor.name,
      url: monitor.url,
      type: monitor.type,
      serverId: monitor.serverId,
      status,
      http_status: res.status,
      elapsed_ms: elapsed,
      checked_at: checkedAt,
      content_type: contentType,
      title,
      flutter_detected: flutterDetected,
      expected_text_matched: expectedMatched,
      body_bytes: rawText.length,
      error:
        expectedMatched === false
          ? `Missing expected text: "${monitor.expectedText}"`
          : undefined,
    };
  } catch (err) {
    return {
      id: monitor.id,
      name: monitor.name,
      url: monitor.url,
      type: monitor.type,
      serverId: monitor.serverId,
      status: "unreachable",
      elapsed_ms: Date.now() - start,
      checked_at: checkedAt,
      error: err instanceof Error ? err.message : "fetch failed",
    };
  }
}
