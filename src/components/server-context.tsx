"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import type { PublicServer } from "@/lib/types";
import { fetcher } from "@/lib/fetcher";

const STORAGE_KEY = "yariride_selected_server";

interface ServerContextValue {
  servers: PublicServer[];
  activeServerId: string;
  activeServer: PublicServer | undefined;
  setActiveServerId: (id: string) => void;
}

const DEFAULT_SERVERS: PublicServer[] = [
  { id: "primary", name: "Primary VPS", configured: true },
];

const ServerContext = createContext<ServerContextValue>({
  servers: DEFAULT_SERVERS,
  activeServerId: "primary",
  activeServer: DEFAULT_SERVERS[0],
  setActiveServerId: () => {},
});

export function ServerProvider({ children }: { children: React.ReactNode }) {
  const [servers, setServers] = useState<PublicServer[]>(DEFAULT_SERVERS);
  const [activeServerId, setActiveServerIdState] = useState<string>("primary");

  useEffect(() => {
    let cancelled = false;

    const stored =
      typeof window !== "undefined"
        ? window.localStorage.getItem(STORAGE_KEY)
        : null;

    fetcher<{ servers: PublicServer[] }>("/api/servers")
      .then((res) => {
        if (cancelled || !res.servers?.length) return;
        setServers(res.servers);
        const preferred =
          stored && res.servers.some((s) => s.id === stored)
            ? stored
            : res.servers[0].id;
        setActiveServerIdState(preferred);
      })
      .catch(() => {
        // Keep default fallback list if offline or unauthenticated.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setActiveServerId = (id: string) => {
    setActiveServerIdState(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
  };

  const activeServer =
    servers.find((s) => s.id === activeServerId) ?? servers[0];

  return (
    <ServerContext.Provider
      value={{ servers, activeServerId, activeServer, setActiveServerId }}
    >
      {children}
    </ServerContext.Provider>
  );
}

export function useSelectedServer() {
  return useContext(ServerContext);
}
