import { NextRequest, NextResponse, connection } from "next/server";
import { authorizeApiRequest } from "@/lib/auth";
import { getActiveAlertsFromState, getAlertConfigSummary } from "@/lib/alerts";

export async function GET(req: NextRequest) {
  await connection();
  const auth = authorizeApiRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  return NextResponse.json(
    {
      ...getAlertConfigSummary(),
      activeAlerts: getActiveAlertsFromState(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
