"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, LogOut, Menu, Server } from "lucide-react";
import { useLatest } from "@/lib/hooks";
import { useSelectedServer } from "@/components/server-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { NAV_ITEMS } from "@/components/layout/nav-items";
import { cn } from "@/lib/utils";
import { formatInTimeZone } from "date-fns-tz";

export function Topbar() {
  const router = useRouter();
  const pathname = usePathname();
  const { data } = useLatest();
  const { servers, activeServerId, setActiveServerId } = useSelectedServer();
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const healthy = data?.api?.prod?.status === "active";

  let updatedStr = "";
  if (data?.timestamp) {
    try {
      updatedStr =
        formatInTimeZone(new Date(data.timestamp), "Asia/Kathmandu", "HH:mm:ss") +
        " NPT";
    } catch {
      updatedStr = "—";
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <header className="flex h-16 items-center justify-between gap-2 border-b px-4 md:px-6">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden shrink-0"
                aria-label="Open navigation menu"
              />
            }
          >
            <Menu className="h-5 w-5" />
          </SheetTrigger>
          <SheetContent side="left" className="w-64 p-0">
            <SheetHeader className="flex h-16 flex-row items-center gap-2 border-b px-6">
              <Activity className="h-5 w-5 text-primary" />
              <SheetTitle className="font-semibold tracking-tight">
                Yari Ride Ops
              </SheetTitle>
            </SheetHeader>
            <nav className="flex-1 space-y-1 p-4">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </Link>
                );
              })}
            </nav>
            {servers.length > 1 && (
              <div className="border-t p-4 space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Server
                </span>
                <div className="flex items-center gap-1.5 rounded-md border bg-background px-2 py-1.5 text-xs">
                  <Server className="h-3.5 w-3.5 text-muted-foreground" />
                  <select
                    aria-label="Select server"
                    value={activeServerId}
                    onChange={(e) => {
                      setActiveServerId(e.target.value);
                      setMenuOpen(false);
                    }}
                    className="w-full bg-transparent font-medium outline-none cursor-pointer"
                  >
                    {servers.map((srv) => (
                      <option
                        key={srv.id}
                        value={srv.id}
                        className="bg-background text-foreground"
                      >
                        {srv.name}
                        {srv.hostLabel ? ` (${srv.hostLabel})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            <div className="border-t p-4 text-xs text-muted-foreground">
              Yarri Ride · v2
            </div>
          </SheetContent>
        </Sheet>

        <Badge variant={healthy ? "default" : "destructive"} className="truncate">
          {healthy ? "All Systems Operational" : "Degraded"}
        </Badge>
        {updatedStr && (
          <span className="hidden text-xs text-muted-foreground sm:inline">
            Updated {updatedStr}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {servers.length > 0 && (
          <div className="hidden sm:flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs">
            <Server className="h-3.5 w-3.5 text-muted-foreground" />
            {servers.length > 1 ? (
              <select
                aria-label="Select server"
                value={activeServerId}
                onChange={(e) => setActiveServerId(e.target.value)}
                className="bg-transparent font-medium outline-none cursor-pointer"
              >
                {servers.map((srv) => (
                  <option
                    key={srv.id}
                    value={srv.id}
                    className="bg-background text-foreground"
                  >
                    {srv.name}
                    {srv.hostLabel ? ` (${srv.hostLabel})` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-medium">
                {servers[0].name}
                {servers[0].hostLabel ? ` (${servers[0].hostLabel})` : ""}
              </span>
            )}
          </div>
        )}

        <ThemeToggle />

        <Button
          variant="ghost"
          size="icon"
          onClick={handleLogout}
          disabled={loggingOut}
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}
