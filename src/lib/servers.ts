export interface ServerConfig {
  id: string;
  name: string;
  hostLabel?: string;
  metricsUrl: string;
  apiKey: string;
}

export interface PublicServer {
  id: string;
  name: string;
  hostLabel?: string;
  configured: boolean;
}

interface RawServerEntry {
  id?: string;
  name?: string;
  hostLabel?: string;
  metricsUrl?: string;
  apiKey?: string;
  apiKeyEnv?: string;
}

function normalizeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

export function getServers(): ServerConfig[] {
  const rawConfig = process.env.SERVERS_CONFIG?.trim();

  if (rawConfig) {
    try {
      const parsed = JSON.parse(rawConfig) as RawServerEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const list = parsed
          .map((entry): ServerConfig | null => {
            const id = entry.id?.trim();
            const name = entry.name?.trim() || id;
            const metricsUrl = entry.metricsUrl
              ? normalizeUrl(entry.metricsUrl)
              : "";
            const apiKey =
              (entry.apiKeyEnv ? process.env[entry.apiKeyEnv]?.trim() : undefined) ||
              entry.apiKey?.trim() ||
              "";

            if (!id || !name || !metricsUrl) return null;
            return {
              id,
              name,
              hostLabel: entry.hostLabel?.trim() || undefined,
              metricsUrl,
              apiKey,
            };
          })
          .filter((item): item is ServerConfig => item !== null);

        if (list.length > 0) {
          return list;
        }
      }
    } catch {
      // Fall back to single server env vars if SERVERS_CONFIG is invalid JSON.
    }
  }

  const metricsUrl = process.env.METRICS_API_URL
    ? normalizeUrl(process.env.METRICS_API_URL)
    : "";
  const apiKey = process.env.METRICS_API_KEY?.trim() || "";

  return [
    {
      id: "primary",
      name: process.env.PRIMARY_SERVER_NAME?.trim() || "Primary VPS",
      hostLabel: process.env.PRIMARY_SERVER_HOST?.trim() || undefined,
      metricsUrl,
      apiKey,
    },
  ];
}

export function getPublicServers(): PublicServer[] {
  return getServers().map((s) => ({
    id: s.id,
    name: s.name,
    hostLabel: s.hostLabel,
    configured: Boolean(s.metricsUrl && s.apiKey),
  }));
}

export function findServer(serverId: string | null | undefined): ServerConfig | null {
  const servers = getServers();
  if (!serverId) return servers[0] ?? null;
  return servers.find((s) => s.id === serverId) ?? null;
}
