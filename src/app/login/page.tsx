"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Eye, EyeOff, Lock, AlertCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";

interface SessionInfo {
  configured: boolean;
  authEnforced: boolean;
  requiresUsername: boolean;
  authenticated: boolean;
}

function getSafeNextPath(): string {
  if (typeof window === "undefined") return "/";
  const rawNext = new URLSearchParams(window.location.search).get("next");
  if (
    rawNext &&
    rawNext.startsWith("/") &&
    !rawNext.startsWith("//") &&
    !rawNext.startsWith("/login")
  ) {
    return rawNext;
  }
  return "/";
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);

  useEffect(() => {
    const target = getSafeNextPath();

    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((info: SessionInfo) => {
        setSessionInfo(info);
        if (info.authenticated) {
          router.replace(target);
        }
      })
      .catch(() => {
        setSessionInfo({
          configured: true,
          authEnforced: true,
          requiresUsername: false,
          authenticated: false,
        });
      });
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: sessionInfo?.requiresUsername ? username : undefined,
          password,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        setSubmitting(false);
        return;
      }

      router.replace(getSafeNextPath());
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-sm">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Activity className="h-5 w-5" />
          </div>
          <CardTitle className="text-xl">Yari Ride Ops</CardTitle>
          <CardDescription>
            Sign in to monitor servers, APIs, and web apps.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {sessionInfo && !sessionInfo.configured && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
              <p className="font-medium">Auth not configured yet</p>
              <p className="mt-1">
                Run <code className="rounded bg-muted px-1">node scripts/hash-password.mjs</code>{" "}
                and add <code className="rounded bg-muted px-1">DASHBOARD_PASSWORD_HASH</code>{" "}
                and <code className="rounded bg-muted px-1">AUTH_SECRET</code> to{" "}
                <code className="rounded bg-muted px-1">.env.local</code>.
              </p>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {sessionInfo?.requiresUsername && (
              <div className="space-y-1.5">
                <label
                  htmlFor="username"
                  className="text-sm font-medium leading-none"
                >
                  Username
                </label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  placeholder="admin"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="password"
                className="text-sm font-medium leading-none"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  autoFocus
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 pr-9 text-sm shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  placeholder="Enter dashboard password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground hover:text-foreground"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={submitting || (sessionInfo !== null && !sessionInfo.configured)}
            >
              <Lock className="mr-2 h-4 w-4" />
              {submitting ? "Signing in..." : "Sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
