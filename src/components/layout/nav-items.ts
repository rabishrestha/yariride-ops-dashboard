import {
  LayoutDashboard,
  Server,
  Wrench,
  ShieldAlert,
  Activity,
} from "lucide-react";

export const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/health", label: "API & Web Health", icon: Activity },
  { href: "/infra", label: "Infrastructure", icon: Server },
  { href: "/housekeeping", label: "Housekeeping", icon: Wrench },
  { href: "/security", label: "Security", icon: ShieldAlert },
];
