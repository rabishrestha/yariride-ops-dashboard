import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextRequest, NextResponse, connection } from "next/server";
import { authorizeApiRequest } from "@/lib/auth";
import { findAction, getActionMode, getPublicActions } from "@/lib/actions";

const execFileAsync = promisify(execFile);
const MAX_OUTPUT = 16_000;

export async function GET(req: NextRequest) {
  await connection();
  const auth = authorizeApiRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  return NextResponse.json(
    {
      mode: getActionMode(),
      actions: getPublicActions(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  const auth = authorizeApiRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: { action?: string; server?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const actionId = typeof body.action === "string" ? body.action.trim() : "";
  const spec = findAction(actionId);
  if (!spec) {
    return NextResponse.json(
      { error: `Unknown or disallowed action: ${actionId}` },
      { status: 400 },
    );
  }

  const mode = getActionMode();
  const executedAt = new Date().toISOString();

  if (mode === "preview") {
    return NextResponse.json({
      ok: false,
      mode,
      action: spec.id,
      executed_at: executedAt,
      error:
        "Live actions are in preview mode. Set OPS_ACTIONS_ENABLED=true (when hosted on the VPS) or CONTROL_API_URL + CONTROL_API_KEY (when hosted remotely).",
      output: `Command to run manually:\n${spec.command}`,
    });
  }

  if (mode === "live-remote") {
    const base = process.env.CONTROL_API_URL!.trim().replace(/\/+$/, "");
    const key = process.env.CONTROL_API_KEY!.trim();

    try {
      const res = await fetch(`${base}/api/actions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          action: spec.id,
          server: typeof body.server === "string" ? body.server : undefined,
        }),
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        return NextResponse.json(
          {
            ok: false,
            mode,
            action: spec.id,
            exit_code: res.status,
            executed_at: executedAt,
            error: payload.error ?? `Control API HTTP ${res.status}`,
            output: typeof payload.output === "string" ? payload.output.slice(0, MAX_OUTPUT) : undefined,
          },
          { status: 200 },
        );
      }

      return NextResponse.json({
        ok: Boolean(payload.ok ?? true),
        mode,
        action: spec.id,
        exit_code: typeof payload.exit_code === "number" ? payload.exit_code : 0,
        output: typeof payload.output === "string" ? payload.output.slice(0, MAX_OUTPUT) : "",
        executed_at: executedAt,
      });
    } catch (err) {
      return NextResponse.json({
        ok: false,
        mode,
        action: spec.id,
        executed_at: executedAt,
        error: err instanceof Error ? err.message : "Control API request failed",
      });
    }
  }

  try {
    const { stdout, stderr } = await execFileAsync(spec.bin, spec.args, {
      timeout: 30_000,
      maxBuffer: 1024 * 1024,
    });
    const combined = [stdout, stderr].filter(Boolean).join("\n").trim();
    return NextResponse.json({
      ok: true,
      mode,
      action: spec.id,
      exit_code: 0,
      output: (combined || "(completed with no output)").slice(0, MAX_OUTPUT),
      executed_at: executedAt,
    });
  } catch (err) {
    const execErr = err as {
      code?: number;
      stdout?: string;
      stderr?: string;
      message?: string;
    };
    const combined = [execErr.stdout, execErr.stderr].filter(Boolean).join("\n").trim();
    return NextResponse.json({
      ok: false,
      mode,
      action: spec.id,
      exit_code: typeof execErr.code === "number" ? execErr.code : 1,
      output: combined ? combined.slice(0, MAX_OUTPUT) : undefined,
      error: execErr.message || "Command failed",
      executed_at: executedAt,
    });
  }
}
