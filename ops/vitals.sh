#!/usr/bin/env bash
# Easy Rider Vitals - Increment 8
# Hang-proof, JSON-safe, extended VPS overview (CPU, inodes, logs, top procs,
# docker stats, SSL cert expiry, failed units, SSH top IPs, optional Flutter web app).
# Usage: ./vitals.sh [--json]
set -euo pipefail

OUTPUT_JSON=0
if [[ "${1:-}" == "--json" ]]; then
  OUTPUT_JSON=1
fi

# --- Optional Configuration (edit as needed) ---
# Filter for docker ps (empty = show all running containers)
DOCKER_FILTER="${DOCKER_FILTER:-yarri_backend|redis-test|flutter|nginx|caddy}"

# Optional Flutter Web App hosted on the same VPS
FLUTTER_WEB_NAME="${FLUTTER_WEB_NAME:-}"
FLUTTER_WEB_LOCAL_URL="${FLUTTER_WEB_LOCAL_URL:-}"   # e.g. http://127.0.0.1:8085
FLUTTER_WEB_PUBLIC_URL="${FLUTTER_WEB_PUBLIC_URL:-}" # e.g. https://app.yariride.com
FLUTTER_WEB_SERVICE="${FLUTTER_WEB_SERVICE:-}"       # e.g. nginx or caddy

# Space-separated domains to check TLS certificate expiry
CERT_DOMAINS="${CERT_DOMAINS:-api.yariride.com api-test.yariride.com}"
if [[ -n "$FLUTTER_WEB_PUBLIC_URL" ]]; then
  flutter_host=$(echo "$FLUTTER_WEB_PUBLIC_URL" | sed -E 's|^https?://([^/:]+).*|\1|')
  if [[ -n "$flutter_host" && " $CERT_DOMAINS " != *" $flutter_host "* ]]; then
    CERT_DOMAINS="$CERT_DOMAINS $flutter_host"
  fi
fi

# --- Helper functions ---
sanitize() {
  tr -d '\n\r\t' | sed 's/\\/\\\\/g; s/"/\\"/g'
}

num_or_zero() {
  local val="${1:-}"
  val=$(printf '%s\n' "$val" | awk 'NF {print $1; exit}')
  if [[ "$val" =~ ^-?[0-9]+([.][0-9]+)?$ ]]; then
    echo "$val"
  else
    echo "0"
  fi
}

int_or_zero() {
  local val="${1:-}"
  val=$(printf '%s\n' "$val" | awk 'NF {print $1; exit}')
  if [[ "$val" =~ ^[0-9]+$ ]]; then
    echo "$val"
  else
    echo "0"
  fi
}

# --- Host metrics ---
get_time() { date -u +"%Y-%m-%dT%H:%M:%SZ" | sanitize; }
get_uptime() { uptime -p 2>/dev/null | sed 's/^up //; s/,$//' | sanitize || echo "unknown"; }
get_load() { awk '{print $1", "$2", "$3}' /proc/loadavg 2>/dev/null | sanitize || echo "0, 0, 0"; }
get_mem() { free -m 2>/dev/null | awk '/^Mem:/ {print $3" / "$2" MB"}' | sanitize || echo "0 / 0 MB"; }
get_swap() { free -m 2>/dev/null | awk '/^Swap:/ {print $3" / "$2" MB"}' | sanitize || echo "0 / 0 MB"; }
get_disk() { timeout 5 df -h "$1" 2>/dev/null | awk 'NR==2 {print $3" / "$2" ("$5")"}' | sanitize || echo "unknown"; }
get_inode_pct() { timeout 5 df -i "$1" 2>/dev/null | awk 'NR==2 {gsub(/%/,"",$5); print $5}' || true; }

get_cpu_stats() {
  local s1 s2
  s1=$(awk '/^cpu / {print $2,$3,$4,$5,$6,$7,$8}' /proc/stat 2>/dev/null || echo "")
  sleep 0.2
  s2=$(awk '/^cpu / {print $2,$3,$4,$5,$6,$7,$8}' /proc/stat 2>/dev/null || echo "")

  if [[ -z "$s1" || -z "$s2" ]]; then
    echo "0 0"
    return
  fi

  awk -v s1="$s1" -v s2="$s2" 'BEGIN {
    split(s1, a, " "); split(s2, b, " ");
    t1=0; t2=0;
    for (i=1; i<=7; i++) { t1+=a[i]; t2+=b[i]; }
    dt = t2 - t1;
    if (dt <= 0) { print "0 0"; exit; }
    didle = b[4] - a[4];
    diow = b[5] - a[5];
    busy = ((dt - didle) / dt) * 100;
    iow = (diow / dt) * 100;
    printf "%.1f %.1f\n", busy, iow;
  }'
}

get_net_totals_mb() {
  awk '
    NR>2 {
      iface=$1; sub(/:/, "", iface);
      if (iface=="lo" || iface ~ /^(docker|veth|br-)/) next;
      rx+=$2; tx+=$10;
    }
    END {
      printf "%.1f %.1f\n", rx/1048576, tx/1048576;
    }
  ' /proc/net/dev 2>/dev/null || echo "0 0"
}

get_dir_size_mb() {
  local path="$1"
  if [[ -e "$path" ]]; then
    local out
    out=$(timeout 5 du -sm "$path" 2>/dev/null || true)
    printf '%s\n' "$out" | awk 'NR==1 {print $1}'
  else
    echo "0"
  fi
}

get_updates_pending() {
  local f="/var/lib/update-notifier/updates-available"
  if [[ -r "$f" ]]; then
    local out
    out=$(grep -oE '^[0-9]+ updates? can be applied' "$f" 2>/dev/null || true)
    printf '%s\n' "$out" | awk 'NR==1 {print $1}'
  else
    echo "0"
  fi
}

get_failed_units_json() {
  if ! command -v systemctl &>/dev/null; then
    echo "[]"
    return
  fi
  local units
  units=$(timeout 5 systemctl --failed --plain --no-legend 2>/dev/null | awk '{print $1}' || true)
  local out="["
  local first=1
  while IFS= read -r u; do
    [[ -z "$u" ]] && continue
    [[ $first -eq 0 ]] && out+=","
    out+="\"$(echo "$u" | sanitize)\""
    first=0
  done <<< "$units"
  out+="]"
  echo "$out"
}

get_top_procs_json() {
  local procs
  procs=$(timeout 5 ps -eo pid,pcpu,pmem,rss,comm --sort=-rss 2>/dev/null | awk 'NR>1 && NR<=6 {printf "%s|%.1f|%.1f|%d|%s\n", $1, $2, $3, int($4/1024), $5}' || true)
  local out="["
  local first=1
  while IFS='|' read -r pid cpu mem rss comm; do
    [[ -z "$pid" ]] && continue
    [[ $first -eq 0 ]] && out+=","
    out+="{\"pid\":$(int_or_zero "$pid"),\"cpu_pct\":$(num_or_zero "$cpu"),\"mem_pct\":$(num_or_zero "$mem"),\"mem_mb\":$(int_or_zero "$rss"),\"name\":\"$(echo "$comm" | sanitize)\"}"
    first=0
  done <<< "$procs"
  out+="]"
  echo "$out"
}

# --- API Check ---
check_api() {
  local name=$1
  local port=$2
  local service="easy-rider-$name"

  local status
  status=$(timeout 5 systemctl is-active "$service" 2>/dev/null | sanitize || echo "inactive")
  local mem
  mem=$(timeout 5 systemctl show -p MemoryCurrent "$service" 2>/dev/null | cut -d= -f2 || echo "0")
  local restarts
  restarts=$(int_or_zero "$(timeout 5 systemctl show -p NRestarts "$service" 2>/dev/null | cut -d= -f2 || echo "0")")
  local since_raw
  since_raw=$(timeout 5 systemctl show -p ActiveEnterTimestamp "$service" 2>/dev/null | cut -d= -f2 || echo "")
  local since
  since=$(date -u -d "$since_raw" +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null | sanitize || echo "")

  if [[ "$mem" == "[not set]" || ! "$mem" =~ ^[0-9]+$ ]]; then mem=0; fi
  local mem_mb=$((mem / 1024 / 1024))

  local http_status="down"
  local http_time="0"

  if [[ "$status" == "active" ]]; then
    local start end
    start=$(date +%s%N)
    if curl -sf --max-time 5 "http://127.0.0.1:$port/health" > /dev/null 2>&1; then
      end=$(date +%s%N)
      http_status="200 OK"
      http_time=$(( (end - start) / 1000000 ))
    else
      http_status="FAILED"
    fi
  fi

  if [[ $OUTPUT_JSON -eq 1 ]]; then
    echo -n "\"$name\": {\"status\":\"$status\",\"mem_mb\":$mem_mb,\"restarts\":$restarts,\"since\":\"$since\",\"http_status\":\"$http_status\",\"http_time_ms\":$http_time}"
  else
    echo "API ($name):"
    echo "  Status:    $status"
    echo "  Memory:    ${mem_mb} MB"
    echo "  Restarts:  $restarts"
    echo "  Health:    $http_status in ${http_time}ms"
    echo ""
  fi
}

# --- Optional Flutter Web / Extra App Check ---
check_apps() {
  if [[ -z "$FLUTTER_WEB_LOCAL_URL" && -z "$FLUTTER_WEB_PUBLIC_URL" ]]; then
    [[ $OUTPUT_JSON -eq 1 ]] && echo -n "{}"
    return
  fi

  local key="flutter_web"
  local svc_status="unknown"
  if [[ -n "$FLUTTER_WEB_SERVICE" ]]; then
    svc_status=$(timeout 5 systemctl is-active "$FLUTTER_WEB_SERVICE" 2>/dev/null | sanitize || echo "inactive")
  fi

  local http_status="down"
  local http_time=0
  local public_ttfb=0

  if [[ -n "$FLUTTER_WEB_LOCAL_URL" ]]; then
    local res code t
    res=$(curl -s --max-time 5 -o /dev/null -w "%{http_code} %{time_starttransfer}" "$FLUTTER_WEB_LOCAL_URL" 2>/dev/null || echo "000 0")
    code=$(echo "$res" | awk '{print $1}')
    t=$(echo "$res" | awk '{print $2}')
    if [[ "$code" =~ ^[23][0-9][0-9]$ ]]; then
      http_status="$code OK"
      svc_status="active"
    else
      http_status="HTTP $code"
    fi
    http_time=$(awk -v t="$(num_or_zero "$t")" 'BEGIN {printf "%.0f", t * 1000}')
  fi

  if [[ -n "$FLUTTER_WEB_PUBLIC_URL" ]]; then
    local pub_res
    pub_res=$(curl -sf --max-time 5 -o /dev/null -w "%{time_starttransfer}" "$FLUTTER_WEB_PUBLIC_URL" 2>/dev/null || echo "0")
    public_ttfb=$(awk -v t="$(num_or_zero "$pub_res")" 'BEGIN {printf "%.0f", t * 1000}')
  fi

  if [[ $OUTPUT_JSON -eq 1 ]]; then
    echo -n "{\"$key\":{\"status\":\"$svc_status\",\"http_status\":\"$http_status\",\"http_time_ms\":$(int_or_zero "$http_time"),\"public_ttfb_ms\":$(int_or_zero "$public_ttfb"),\"url\":\"$(echo "$FLUTTER_WEB_PUBLIC_URL" | sanitize)\"}}"
  else
    echo "App (${FLUTTER_WEB_NAME:-Flutter Web}):"
    echo "  Status:      $svc_status"
    echo "  Local HTTP:  $http_status in ${http_time}ms"
    echo "  Public TTFB: ${public_ttfb}ms"
    echo ""
  fi
}

# --- DB / Cache / Queue Checks ---
check_infra() {
  local pg_conns pg_size_ride pg_size_test
  pg_conns=$(int_or_zero "$(timeout 5 docker exec -i yarri_backend-postgres-1 psql -U postgres -tAc "SELECT count(*) FROM pg_stat_activity WHERE state = 'active';" 2>/dev/null || echo "0")")
  pg_size_ride=$(timeout 5 docker exec -i yarri_backend-postgres-1 psql -U postgres -tAc "SELECT pg_size_pretty(pg_database_size('ride'));" 2>/dev/null | sanitize || echo "unknown")
  pg_size_test=$(timeout 5 docker exec -i yarri_backend-postgres-1 psql -U postgres -tAc "SELECT pg_size_pretty(pg_database_size('ride_test'));" 2>/dev/null | sanitize || echo "unknown")

  local redis_mem redis_keys redis_test_mem redis_test_keys
  redis_mem=$(timeout 5 docker exec -i yarri_backend-redis-1 redis-cli info memory 2>/dev/null | grep '^used_memory_human:' | cut -d: -f2 | sanitize || echo "unknown")
  redis_keys=$(int_or_zero "$(timeout 5 docker exec -i yarri_backend-redis-1 redis-cli dbsize 2>/dev/null || echo "0")")
  redis_test_mem=$(timeout 5 docker exec -i yarri_backend-redis-test-1 redis-cli info memory 2>/dev/null | grep '^used_memory_human:' | cut -d: -f2 | sanitize || echo "unknown")
  redis_test_keys=$(int_or_zero "$(timeout 5 docker exec -i yarri_backend-redis-test-1 redis-cli dbsize 2>/dev/null || echo "0")")

  local rmq_queues
  rmq_queues=$(timeout 5 docker exec -i yarri_backend-rabbitmq-1 rabbitmqctl -q list_queues name messages consumers 2>/dev/null | grep -v "Timeout" | grep -v "Listing" | grep -v "^$" || true)

  if [[ $OUTPUT_JSON -eq 1 ]]; then
    echo -n "\"postgres\": {\"active_conns\":$pg_conns,\"size_ride\":\"$pg_size_ride\",\"size_test\":\"$pg_size_test\"},"
    echo -n "\"redis_prod\": {\"mem\":\"$redis_mem\",\"keys\":$redis_keys},"
    echo -n "\"redis_test\": {\"mem\":\"$redis_test_mem\",\"keys\":$redis_test_keys},"

    if [[ -z "$rmq_queues" ]]; then
      echo -n "\"rabbitmq\": \"active\""
    else
      local rmq_clean
      rmq_clean=$(echo "$rmq_queues" | tr '\n' ' ' | sanitize)
      echo -n "\"rabbitmq\": \"$rmq_clean\""
    fi
  else
    echo "PostgreSQL:"
    echo "  Active Conns: $pg_conns"
    echo "  Size (ride):  $pg_size_ride"
    echo "  Size (test):  $pg_size_test"
    echo ""
    echo "Redis (Prod :6379):"
    echo "  Memory:       $redis_mem"
    echo "  Keys:         $redis_keys"
    echo ""
    echo "Redis (Test :6380):"
    echo "  Memory:       $redis_test_mem"
    echo "  Keys:         $redis_test_keys"
    echo ""
    echo "RabbitMQ Queues:"
    if [[ -z "$rmq_queues" ]]; then
      echo "  (none or unreachable)"
    else
      echo "$rmq_queues" | awk '{printf "  %-30s %s msgs, %s consumers\n", $1, $2, $3}'
    fi
    echo ""
  fi
}

# --- Security Check ---
check_security() {
  local ssh_logs ssh_fails top_ips_json
  ssh_logs=$(timeout 5 journalctl -u ssh --since "24 hours ago" --no-pager -o cat 2>/dev/null | grep "Failed password" || true)
  if [[ -n "$ssh_logs" ]]; then
    ssh_fails=$(echo "$ssh_logs" | wc -l | tr -d '[:space:]')
  else
    ssh_fails=0
  fi
  ssh_fails=$(int_or_zero "$ssh_fails")

  top_ips_json="["
  if [[ -n "$ssh_logs" ]]; then
    local ip_lines first=1
    ip_lines=$(echo "$ssh_logs" | grep -oE 'from ([0-9]{1,3}\.){3}[0-9]{1,3}' | awk '{print $2}' | sort | uniq -c | sort -rn | head -n 5 || true)
    while read -r count ip; do
      [[ -z "$ip" ]] && continue
      [[ $first -eq 0 ]] && top_ips_json+=","
      top_ips_json+="{\"ip\":\"$(echo "$ip" | sanitize)\",\"count\":$(int_or_zero "$count")}"
      first=0
    done <<< "$ip_lines"
  fi
  top_ips_json+="]"

  local ports
  ports=$(ss -tln 2>/dev/null | awk '{print $4}' | grep -oE '[0-9]+$' | sort -n | uniq | tr '\n' ',' | sed 's/,$//' | sanitize || echo "")

  local ufw_status="unknown"
  if command -v ufw &>/dev/null; then
    ufw_status=$(timeout 3 ufw status 2>/dev/null | awk '/^Status:/ {print $2}' | sanitize || echo "unknown")
    [[ -z "$ufw_status" ]] && ufw_status="unknown"
  fi

  local f2b_banned=0
  if command -v fail2ban-client &>/dev/null; then
    f2b_banned=$(int_or_zero "$(timeout 3 fail2ban-client status sshd 2>/dev/null | awk -F: '/Currently banned/ {print $2}' || echo "0")")
  fi

  local active_sessions
  active_sessions=$(int_or_zero "$(who 2>/dev/null | wc -l || echo "0")")

  if [[ $OUTPUT_JSON -eq 1 ]]; then
    echo -n "\"ssh_failed_24h\":$ssh_fails,\"listening_ports\":\"$ports\",\"ufw_status\":\"$ufw_status\",\"fail2ban_banned\":$f2b_banned,\"active_sessions\":$active_sessions,\"ssh_top_ips\":$top_ips_json"
  else
    echo "Security:"
    echo "  SSH Failed Logins (24h): $ssh_fails"
    echo "  Active Sessions:         $active_sessions"
    echo "  UFW Firewall:            $ufw_status"
    echo "  Fail2ban Banned (sshd):  $f2b_banned"
    echo "  Listening Ports:         $ports"
    if [[ "$ssh_fails" -gt 100 ]]; then
      echo "  WARNING: High volume of failed SSH attempts."
    fi
    echo ""
  fi
}

# --- Cloudflare Tunnel Status Check ---
check_cloudflared() {
  local status connections protocol
  status=$(timeout 5 systemctl is-active cloudflared 2>/dev/null | sanitize || echo "inactive")
  connections=0
  protocol="unknown"

  if [[ "$status" == "active" ]]; then
    local conn_lines
    conn_lines=$(timeout 5 journalctl -u cloudflared -n 200 --no-pager -o cat 2>/dev/null | grep "Registered tunnel connection" || true)
    if [[ -n "$conn_lines" ]]; then
      connections=$(int_or_zero "$(echo "$conn_lines" | wc -l)")
    fi

    local override_file="/etc/systemd/system/cloudflared.service.d/override.conf"
    if [[ -f "$override_file" ]] && grep -q "TUNNEL_TRANSPORT_PROTOCOL=http2" "$override_file" 2>/dev/null; then
      protocol="http2"
    elif [[ -f "$override_file" ]] && grep -q "TUNNEL_TRANSPORT_PROTOCOL=quic" "$override_file" 2>/dev/null; then
      protocol="quic"
    else
      protocol="quic (default)"
    fi
  fi

  if [[ $OUTPUT_JSON -eq 1 ]]; then
    echo -n "\"status\":\"$status\",\"connections\":$connections,\"protocol\":\"$protocol\""
  else
    echo "Cloudflare Tunnel:"
    echo "  Status:      $status"
    echo "  Connections: $connections registered"
    echo "  Protocol:    $protocol"
    echo ""
  fi
}

# --- Cloudflare Edge Latency Check ---
check_cloudflare_latency() {
  local prod_ttfb=0 test_ttfb=0 prod_res test_res

  prod_res=$(curl -sf --max-time 5 -o /dev/null -w "%{time_starttransfer}" https://api.yariride.com/health 2>/dev/null || echo "0")
  prod_ttfb=$(awk -v t="$(num_or_zero "$prod_res")" 'BEGIN {printf "%.0f", t * 1000}')

  test_res=$(curl -sf --max-time 5 -o /dev/null -w "%{time_starttransfer}" https://api-test.yariride.com/health 2>/dev/null || echo "0")
  test_ttfb=$(awk -v t="$(num_or_zero "$test_res")" 'BEGIN {printf "%.0f", t * 1000}')

  if [[ $OUTPUT_JSON -eq 1 ]]; then
    echo -n "\"prod_ttfb_ms\":$(int_or_zero "$prod_ttfb"),\"test_ttfb_ms\":$(int_or_zero "$test_ttfb")"
  else
    echo "Cloudflare Edge Latency (TTFB):"
    echo "  Prod: ${prod_ttfb}ms"
    echo "  Test: ${test_ttfb}ms"
    echo ""
  fi
}

# --- TLS Certificate Expiry Check ---
check_certs() {
  if ! command -v openssl &>/dev/null; then
    [[ $OUTPUT_JSON -eq 1 ]] && echo -n "[]"
    return
  fi

  local out="[" first=1
  for domain in $CERT_DOMAINS; do
    local enddate days_left=-1
    enddate=$(echo | timeout 5 openssl s_client -servername "$domain" -connect "${domain}:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2 || echo "")
    if [[ -n "$enddate" ]]; then
      local end_epoch now_epoch
      end_epoch=$(date -d "$enddate" +%s 2>/dev/null || echo "0")
      now_epoch=$(date +%s)
      if [[ "$end_epoch" -gt 0 ]]; then
        days_left=$(( (end_epoch - now_epoch) / 86400 ))
      fi
    fi

    if [[ $OUTPUT_JSON -eq 1 ]]; then
      [[ $first -eq 0 ]] && out+=","
      out+="{\"domain\":\"$(echo "$domain" | sanitize)\",\"days_left\":$days_left,\"expires\":\"$(echo "$enddate" | sanitize)\"}"
      first=0
    else
      echo "  $domain: ${days_left}d left ($enddate)"
    fi
  done

  if [[ $OUTPUT_JSON -eq 1 ]]; then
    out+="]"
    echo -n "$out"
  fi
}

# --- Docker Check (status + live stats) ---
check_docker() {
  if ! command -v docker &>/dev/null; then
    [[ $OUTPUT_JSON -eq 1 ]] && echo -n "\"docker\": {},\"docker_stats\": []"
    return
  fi

  local containers
  if [[ -n "$DOCKER_FILTER" ]]; then
    containers=$(timeout 5 docker ps --format '{{.Names}}|{{.Status}}' 2>/dev/null | grep -E "$DOCKER_FILTER" || true)
  else
    containers=$(timeout 5 docker ps --format '{{.Names}}|{{.Status}}' 2>/dev/null || true)
  fi

  local stats_raw
  stats_raw=$(timeout 5 docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}|{{.NetIO}}' 2>/dev/null || true)

  if [[ $OUTPUT_JSON -eq 1 ]]; then
    echo -n "\"docker\": {"
    local first=1
    if [[ -n "$containers" ]]; then
      while IFS='|' read -r name status; do
        [[ -z "$name" ]] && continue
        [[ $first -eq 0 ]] && echo -n ","
        echo -n "\"$(echo "$name" | sanitize)\": \"$(echo "$status" | sanitize)\""
        first=0
      done <<< "$containers"
    fi
    echo -n "},"

    echo -n "\"docker_stats\": ["
    first=1
    if [[ -n "$stats_raw" ]]; then
      while IFS='|' read -r name cpu mem_usage mem_pct net_io; do
        [[ -z "$name" ]] && continue
        if [[ -n "$DOCKER_FILTER" ]] && ! echo "$name" | grep -qE "$DOCKER_FILTER"; then
          continue
        fi
        local cpu_clean mem_pct_clean restarts
        cpu_clean=$(num_or_zero "$(echo "$cpu" | tr -d '%')")
        mem_pct_clean=$(num_or_zero "$(echo "$mem_pct" | tr -d '%')")
        restarts=$(int_or_zero "$(timeout 3 docker inspect --format '{{.RestartCount}}' "$name" 2>/dev/null || echo "0")")
        [[ $first -eq 0 ]] && echo -n ","
        echo -n "{\"name\":\"$(echo "$name" | sanitize)\",\"cpu_pct\":$cpu_clean,\"mem_usage\":\"$(echo "$mem_usage" | sanitize)\",\"mem_pct\":$mem_pct_clean,\"net_io\":\"$(echo "$net_io" | sanitize)\",\"restarts\":$restarts}"
        first=0
      done <<< "$stats_raw"
    fi
    echo -n "]"
  else
    echo "Docker Containers:"
    if [[ -z "$containers" ]]; then
      echo "  (none running)"
    else
      while IFS='|' read -r name status; do
        printf "  %-30s %s\n" "$name:" "$status"
      done <<< "$containers"
    fi
    echo ""
  fi
}

# --- Main Execution ---
read -r CPU_PCT IO_WAIT_PCT <<< "$(get_cpu_stats)"
read -r NET_RX_MB NET_TX_MB <<< "$(get_net_totals_mb)"
CPU_CORES=$(int_or_zero "$(nproc 2>/dev/null || echo "1")")
INODE_ROOT_PCT=$(int_or_zero "$(get_inode_pct /)")
LOG_SIZE_MB=$(int_or_zero "$(get_dir_size_mb /var/log)")
JOURNAL_SIZE_MB=$(int_or_zero "$(get_dir_size_mb /var/log/journal)")
VITALS_LOG_MB=$(int_or_zero "$(get_dir_size_mb /var/log/easy-rider/vitals.jsonl)")
UPDATES_PENDING=$(int_or_zero "$(get_updates_pending)")
REBOOT_REQUIRED=false
[[ -f /var/run/reboot-required ]] && REBOOT_REQUIRED=true

if [[ $OUTPUT_JSON -eq 1 ]]; then
  echo "{"
  echo "  \"timestamp\": \"$(get_time)\","
  echo -n "  \"host\": {"
  echo -n "\"uptime\":\"$(get_uptime)\",\"load\":\"$(get_load)\","
  echo -n "\"mem\":\"$(get_mem)\",\"swap\":\"$(get_swap)\","
  echo -n "\"disk_root\":\"$(get_disk /)\",\"disk_opt\":\"$(get_disk /opt)\","
  echo -n "\"cpu_pct\":$(num_or_zero "$CPU_PCT"),\"cpu_cores\":$CPU_CORES,\"io_wait_pct\":$(num_or_zero "$IO_WAIT_PCT"),"
  echo -n "\"inode_root_pct\":$INODE_ROOT_PCT,"
  echo -n "\"net_rx_mb\":$(num_or_zero "$NET_RX_MB"),\"net_tx_mb\":$(num_or_zero "$NET_TX_MB"),"
  echo -n "\"log_size_mb\":$LOG_SIZE_MB,\"journal_size_mb\":$JOURNAL_SIZE_MB,\"vitals_log_mb\":$VITALS_LOG_MB,"
  echo -n "\"updates_pending\":$UPDATES_PENDING,\"reboot_required\":$REBOOT_REQUIRED,"
  echo -n "\"systemd_failed\":$(get_failed_units_json),"
  echo -n "\"top_procs\":$(get_top_procs_json)"
  echo "},"

  echo -n "  \"api\": {"
  echo -n "$(check_api prod 8080),"
  echo -n "$(check_api test 8081)"
  echo "},"

  echo -n "  \"apps\": $(check_apps),"

  echo -n "  \"infra\": {"
  echo -n "$(check_infra)"
  echo "},"

  echo -n "  \"security\": {"
  echo -n "$(check_security)"
  echo "},"

  echo -n "  \"cloudflared\": {"
  echo -n "$(check_cloudflared)"
  echo "},"

  echo -n "  \"cloudflare_latency\": {"
  echo -n "$(check_cloudflare_latency)"
  echo "},"

  echo -n "  \"certs\": $(check_certs),"

  echo -n "  "
  check_docker
  echo ""
  echo "}"
else
  echo "=================================================="
  echo " Easy Rider Vitals - $(get_time)"
  echo "=================================================="
  echo ""

  echo "Host:"
  echo "  Uptime:    $(get_uptime)"
  echo "  CPU:       ${CPU_PCT}% (${CPU_CORES} cores, iowait ${IO_WAIT_PCT}%)"
  echo "  Load:      $(get_load)"
  echo "  Memory:    $(get_mem)"
  echo "  Swap:      $(get_swap)"
  echo "  Disk (/):  $(get_disk /) (inodes ${INODE_ROOT_PCT}%)"
  echo "  Disk (/opt): $(get_disk /opt)"
  echo "  Logs:      /var/log ${LOG_SIZE_MB}MB | journal ${JOURNAL_SIZE_MB}MB | vitals.jsonl ${VITALS_LOG_MB}MB"
  echo "  Updates:   ${UPDATES_PENDING} pending | reboot required: ${REBOOT_REQUIRED}"
  echo ""

  check_api prod 8080
  check_api test 8081
  check_apps
  check_infra
  check_security
  check_cloudflared
  check_cloudflare_latency
  echo "TLS Certificates:"
  check_certs
  echo ""
  check_docker
fi
