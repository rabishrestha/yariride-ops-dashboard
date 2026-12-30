export interface ProcessInfo {
  pid: number;
  name: string;
  cpu_pct: number;
  mem_pct: number;
  mem_mb: number;
}

export interface HostMetrics {
  uptime: string;
  load: string;
  mem: string;
  swap: string;
  disk_root: string;
  disk_opt: string;
  cpu_pct?: number;
  cpu_cores?: number;
  io_wait_pct?: number;
  inode_root_pct?: number;
  net_rx_mb?: number;
  net_tx_mb?: number;
  log_size_mb?: number;
  journal_size_mb?: number;
  vitals_log_mb?: number;
  updates_pending?: number;
  reboot_required?: boolean;
  systemd_failed?: string[];
  top_procs?: ProcessInfo[];
}

export interface ApiService {
  status: string;
  mem_mb?: number;
  restarts?: number;
  since?: string;
  http_status?: string;
  http_time_ms: number;
  public_ttfb_ms?: number;
  url?: string;
}

export interface InfraMetrics {
  postgres: {
    active_conns: number;
    size_ride: string;
    size_test: string;
    [k: string]: unknown;
  };
  redis_prod: { mem: string; keys: number };
  redis_test?: { mem: string; keys: number };
  rabbitmq: string;
}

export interface SshTopIp {
  ip: string;
  count: number;
}

export interface SecurityMetrics {
  ssh_failed_24h: number;
  listening_ports: string;
  ufw_status?: string;
  fail2ban_banned?: number;
  active_sessions?: number;
  ssh_top_ips?: SshTopIp[];
}

export interface CloudflaredMetrics {
  status: string;
  connections: number;
  protocol: string;
}

export interface CloudflareLatency {
  prod_ttfb_ms: number;
  test_ttfb_ms: number;
}

export interface CertInfo {
  domain: string;
  days_left: number;
  expires: string;
}

export interface DockerStat {
  name: string;
  cpu_pct: number;
  mem_usage: string;
  mem_pct: number;
  net_io: string;
  restarts: number;
}

export interface Snapshot {
  timestamp: string;
  host: HostMetrics;
  api: { prod: ApiService; test: ApiService };
  infra: InfraMetrics;
  security: SecurityMetrics;
  cloudflared: CloudflaredMetrics;
  cloudflare_latency: CloudflareLatency;
  docker: Record<string, string>;
  docker_stats?: DockerStat[];
  certs?: CertInfo[];
  apps?: Record<string, ApiService>;
}

export type Status = "ok" | "warn" | "error" | "unknown";

export interface HealthCheck {
  status: string;
  message: string;
  duration: number; // nanoseconds
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface HealthPayload {
  env: "prod" | "test";
  status: "healthy" | "degraded" | "unhealthy" | "critical" | "unreachable";
  http_status?: number;
  version?: string;
  uptime?: number;
  timestamp?: string;
  checks?: Record<string, HealthCheck>;
  summary?: {
    total: number;
    healthy: number;
    degraded: number;
    unhealthy: number;
    critical: number;
  };
  metadata?: { cache_ttl?: string; check_duration?: string };
  elapsed_ms: number;
  checked_at: string;
  error?: string;
}

export interface HealthSummary {
  total: number;
  healthy: number;
  degraded: number;
  unhealthy: number;
  critical: number;
}

export interface HealthRedisInfo {
  used_memory: number;
  used_memory_human: string;
  used_memory_peak: number;
  used_memory_peak_perc: string;
  used_memory_rss: number;
  mem_fragmentation_ratio: number;
  mem_clients_normal: number;
  mem_clients_slaves: number;
  maxmemory: number;
  maxmemory_human: string;
  maxmemory_policy: string;
  allocator_frag_ratio: number;
  active_defrag_running: number;
}

export interface PublicServer {
  id: string;
  name: string;
  hostLabel?: string;
  configured: boolean;
}

export type MonitorType = "json-health" | "web";

export interface MonitorConfig {
  id: string;
  name: string;
  url: string;
  type: MonitorType;
  serverId: string;
  expectedText?: string;
}

export interface MonitorResult {
  id: string;
  name: string;
  url: string;
  type: MonitorType;
  serverId: string;
  status: string;
  http_status?: number;
  elapsed_ms: number;
  checked_at: string;
  content_type?: string;
  title?: string;
  flutter_detected?: boolean;
  expected_text_matched?: boolean;
  body_bytes?: number;
  version?: string;
  uptime?: number;
  summary?: HealthSummary;
  error?: string;
}

export interface MonitorsResponse {
  monitors: MonitorResult[];
  webConfigured: boolean;
  checked_at: string;
}

export type ActionMode = "live-remote" | "live-local" | "preview";
export type ActionRisk = "safe" | "moderate" | "high";

export interface OpsActionDefinition {
  id: string;
  label: string;
  category: "diagnostics" | "maintenance" | "services";
  risk: ActionRisk;
  description: string;
  command: string;
}

export interface OpsActionResult {
  ok: boolean;
  mode: ActionMode;
  action: string;
  exit_code?: number;
  output?: string;
  error?: string;
  executed_at: string;
}
