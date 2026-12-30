"use client";
import useSWR from "swr";
import { fetcher } from "./fetcher";
import type { MonitorsResponse, Snapshot } from "./types";
import { useSelectedServer } from "@/components/server-context";

function buildVitalsUrl(serverId: string, hours?: number): string {
  const params = new URLSearchParams();
  if (serverId) params.set("server", serverId);
  if (hours !== undefined) params.set("hours", String(hours));
  const qs = params.toString();
  return qs ? `/api/vitals?${qs}` : "/api/vitals";
}

export function useLatest(serverIdOverride?: string) {
  const { activeServerId } = useSelectedServer();
  const serverId = serverIdOverride ?? activeServerId;
  return useSWR<Snapshot>(buildVitalsUrl(serverId), fetcher, {
    refreshInterval: 30_000,
    revalidateOnFocus: false,
    errorRetryCount: 3,
  });
}

export function useHistory(hours = 24, serverIdOverride?: string) {
  const { activeServerId } = useSelectedServer();
  const serverId = serverIdOverride ?? activeServerId;
  return useSWR<Snapshot[]>(buildVitalsUrl(serverId, hours), fetcher, {
    refreshInterval: 60_000,
    revalidateOnFocus: false,
    errorRetryCount: 3,
  });
}

export function useSampledHistory(
  hours = 24,
  every = 1,
  serverIdOverride?: string,
) {
  const { data, error, isLoading } = useHistory(hours, serverIdOverride);
  const sampled = every === 1 ? data : data?.filter((_, i) => i % every === 0);
  return { data: sampled, error, isLoading };
}

export function useMonitors(type?: "web" | "json-health") {
  const { activeServerId } = useSelectedServer();
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (activeServerId) params.set("server", activeServerId);
  const qs = params.toString();
  const url = qs ? `/api/monitors?${qs}` : "/api/monitors";

  return useSWR<MonitorsResponse>(url, fetcher, {
    refreshInterval: 30_000,
    revalidateOnFocus: false,
    errorRetryCount: 2,
  });
}
