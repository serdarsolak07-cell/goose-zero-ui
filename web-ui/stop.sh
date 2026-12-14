#!/usr/bin/env bash
# goose web UI durdurucu (Linux / macOS)
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$DIR/data/webui.pid"
LOG_FILE="$DIR/data/webui.log"

have() { command -v "$1" >/dev/null 2>&1; }

pids_on_port() {
  local port="$1"
  if have ss; then
    ss -ltnp 2>/dev/null | grep "127.0.0.1:$port" | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -1
  elif have lsof; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | head -1
  fi
}

stop_pid() {
  local pid="$1"
  kill "$pid" 2>/dev/null || true
  for _ in $(seq 1 20); do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 0.25
  done
  kill -9 "$pid" 2>/dev/null || true
}

SERVICE_UNIT="$HOME/.config/systemd/user/goose-web-ui.service"
if [ -f "$SERVICE_UNIT" ] && have systemctl && [ "$(systemctl --user is-active goose-web-ui.service 2>/dev/null || true)" = "active" ]; then
  systemctl --user stop goose-web-ui.service && echo "goose web UI durduruldu (systemd: goose-web-ui.service)."
  exit 0
fi

STOPPED=0
if [ -f "$PID_FILE" ]; then
  PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "${PID:-}" ] && kill -0 "$PID" 2>/dev/null; then
    stop_pid "$PID"
    echo "goose web UI durduruldu (pid $PID)."
    STOPPED=1
  fi
  rm -f "$PID_FILE"
fi

if [ "$STOPPED" = "0" ] && [ -f "$LOG_FILE" ]; then
  for PORT_NUM in $(grep -o 'http://127.0.0.1:[0-9]*' "$LOG_FILE" 2>/dev/null | cut -d: -f3 | sort -u | tac); do
    have curl || break
    DIR_AT_PORT="$(curl -sf -m 2 "http://127.0.0.1:$PORT_NUM/api/health" 2>/dev/null | grep -o '"dir":"[^"]*"' | cut -d'"' -f4 || true)"
    [ "${DIR_AT_PORT:-}" = "$DIR" ] || continue
    NPID="$(pids_on_port "$PORT_NUM" || true)"
    if [ -n "${NPID:-}" ]; then
      stop_pid "$NPID"
      echo "goose web UI durduruldu (pid $NPID, port $PORT_NUM)."
      STOPPED=1
      break
    fi
  done
fi

[ "$STOPPED" = "0" ] && echo "Çalışan goose web UI bulunamadı."
exit 0
