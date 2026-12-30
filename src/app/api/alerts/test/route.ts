import { NextRequest, NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/auth";
import { sendAlertNotifications } from "@/lib/alerts";

export async function POST(req: NextRequest) {
  const auth = authorizeApiRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const stamp = new Date().toISOString();
  const result = await sendAlertNotifications({
    subject: "[Yari Ride Ops] Test Alert Email",
    text: `This is a test alert from Yari Ride Ops (${stamp}).\n\nIf you received this email, alerting is configured correctly.`,
    html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:16px;color:#111827;">
      <h2 style="margin:0 0 8px;">Yari Ride Ops — Test Alert</h2>
      <p style="margin:0 0 8px;">If you received this email, alert delivery is configured correctly.</p>
      <p style="margin:0;color:#6b7280;font-size:12px;">Sent at ${stamp}</p>
    </div>`,
  });

  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
