import type { ActionMode, OpsActionDefinition } from "./types";

export interface ServerActionSpec extends OpsActionDefinition {
  bin: string;
  args: string[];
}

export const OPS_ACTIONS: ServerActionSpec[] = [
  {
    id: "docker-df",
    label: "Inspect Docker disk usage",
    category: "diagnostics",
    risk: "safe",
    description: "Read-only summary of images, containers, volumes, and build cache.",
    command: "docker system df",
    bin: "docker",
    args: ["system", "df"],
  },
  {
    id: "failed-units",
    label: "List failed systemd units",
    category: "diagnostics",
    risk: "safe",
    description: "Check which system services are currently in a failed state.",
    command: "systemctl --failed --no-pager",
    bin: "systemctl",
    args: ["--failed", "--no-pager"],
  },
  {
    id: "collect-vitals",
    label: "Run vitals.sh now",
    category: "diagnostics",
    risk: "safe",
    description: "Collect a fresh snapshot immediately without waiting for cron.",
    command: "/opt/easy-rider/ops/vitals.sh",
    bin: "/opt/easy-rider/ops/vitals.sh",
    args: [],
  },
  {
    id: "vacuum-logs",
    label: "Rotate logs",
    category: "maintenance",
    risk: "moderate",
    description: "Force logrotate for /etc/logrotate.d/yarri to compress old logs.",
    command: "sudo logrotate -f /etc/logrotate.d/yarri",
    bin: "sudo",
    args: ["logrotate", "-f", "/etc/logrotate.d/yarri"],
  },
  {
    id: "vacuum-journal",
    label: "Vacuum systemd journal (200 MB)",
    category: "maintenance",
    risk: "safe",
    description: "Trim /var/log/journal down to 200 MB safely without affecting running services.",
    command: "sudo journalctl --vacuum-size=200M",
    bin: "sudo",
    args: ["journalctl", "--vacuum-size=200M"],
  },
  {
    id: "prune-docker",
    label: "Prune unused Docker data",
    category: "maintenance",
    risk: "moderate",
    description: "Remove dangling images, stopped containers, and build cache (keeps volumes safe).",
    command: "docker system prune -f",
    bin: "docker",
    args: ["system", "prune", "-f"],
  },
  {
    id: "restart-prod",
    label: "Restart Prod API",
    category: "services",
    risk: "high",
    description: "Restart the easy-rider-prod systemd service (brief downtime).",
    command: "sudo systemctl restart easy-rider-prod",
    bin: "sudo",
    args: ["systemctl", "restart", "easy-rider-prod"],
  },
  {
    id: "restart-test",
    label: "Restart Test API",
    category: "services",
    risk: "moderate",
    description: "Restart the easy-rider-test systemd service.",
    command: "sudo systemctl restart easy-rider-test",
    bin: "sudo",
    args: ["systemctl", "restart", "easy-rider-test"],
  },
  {
    id: "restart-cloudflared",
    label: "Restart Cloudflare Tunnel",
    category: "services",
    risk: "high",
    description: "Reconnect cloudflared if edge routing or connections stall.",
    command: "sudo systemctl restart cloudflared",
    bin: "sudo",
    args: ["systemctl", "restart", "cloudflared"],
  },
  {
    id: "reload-nginx",
    label: "Reload Nginx",
    category: "services",
    risk: "safe",
    description: "Gracefully reload Nginx config (useful after Flutter web deploys).",
    command: "sudo systemctl reload nginx",
    bin: "sudo",
    args: ["systemctl", "reload", "nginx"],
  },
];

export function getPublicActions(): OpsActionDefinition[] {
  return OPS_ACTIONS.map(({ id, label, category, risk, description, command }) => ({
    id,
    label,
    category,
    risk,
    description,
    command,
  }));
}

export function findAction(id: string): ServerActionSpec | undefined {
  return OPS_ACTIONS.find((a) => a.id === id);
}

export function getActionMode(): ActionMode {
  if (process.env.CONTROL_API_URL?.trim() && process.env.CONTROL_API_KEY?.trim()) {
    return "live-remote";
  }
  if (process.env.OPS_ACTIONS_ENABLED === "true") {
    return "live-local";
  }
  return "preview";
}
