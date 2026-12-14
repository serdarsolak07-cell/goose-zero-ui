#!/usr/bin/env bash
# goose web UI başlatıcı (Linux / macOS)
# Kullanım: ./start.sh            → arka planda başlat + tarayıcı aç
#           NO_OPEN=1 ./start.sh  → tarayıcı açma
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$DIR")"
PID_FILE="$DIR/data/webui.pid"
LOG_FILE="$DIR/data/webui.log"
PREFERRED_PORT="${PORT:-7331}"

mkdir -p "$DIR/data"

have() { command -v "$1" >/dev/null 2>&1; }

http_ok() { have curl && curl -sf -m 2 "$1/api/health" >/dev/null 2>&1; }

# /api/health yalnızca bu dizinden çalışan örneği kabul eder
instance_running() {
  have curl || return 1
  local dir
  dir="$(curl -sf -m 2 "$1/api/health" 2>/dev/null | grep -o '"dir":"[^"]*"' | cut -d'"' -f4 || true)"
  [ -n "$dir" ] && [ "$dir" = "$DIR" ]
}

port_busy() {
  if have ss; then
    ss -ltn 2>/dev/null | grep -q "127.0.0.1:$1 "
  elif have lsof; then
    lsof -nP -iTCP:"$1" -sTCP:LISTEN -t >/dev/null 2>&1
  else
    return 1
  fi
}

pids_on_port() {
  local port="$1"
  if have ss; then
    ss -ltnp 2>/dev/null | grep "127.0.0.1:$port" | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -1
  elif have lsof; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | head -1
  fi
}

web_url_from_log() {
  [ -f "$LOG_FILE" ] || return 0
  grep -o 'goose web UI[^:]*http://127.0.0.1:[0-9]*' "$LOG_FILE" 2>/dev/null | grep -o 'http://127.0.0.1:[0-9]*' | tail -1 || true
}

open_browser() {
  [ "${NO_OPEN:-0}" = "1" ] && return 0
  case "$(uname -s)" in
    Darwin)
      have open && open "$1" >/dev/null 2>&1 &
      ;;
    *)
      if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && have xdg-open; then
        xdg-open "$1" >/dev/null 2>&1 &
      fi
      ;;
  esac
}

# --- zaten çalışıyor mu? ---
if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "${OLD_PID:-}" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    URL="$(web_url_from_log)"
    if [ -n "${URL:-}" ] && instance_running "$URL"; then
      echo "goose web UI zaten çalışıyor: $URL"
      open_browser "$URL"
      exit 0
    fi
    if instance_running "http://127.0.0.1:$PREFERRED_PORT"; then
      echo "goose web UI zaten çalışıyor: http://127.0.0.1:$PREFERRED_PORT"
      open_browser "http://127.0.0.1:$PREFERRED_PORT"
      exit 0
    fi
  fi
  rm -f "$PID_FILE"
fi

# systemd servisi kuruluysa onu kullan (denetimsiz ikinci örnek açmayalım)
SERVICE_UNIT="$HOME/.config/systemd/user/goose-web-ui.service"
if [ -f "$SERVICE_UNIT" ] && have systemctl; then
  if [ "$(systemctl --user is-active goose-web-ui.service 2>/dev/null || true)" != "active" ]; then
    systemctl --user start goose-web-ui.service
    for _ in $(seq 1 40); do
      sleep 0.5
      URL="$(web_url_from_log)"
      instance_running "http://127.0.0.1:$PREFERRED_PORT" && URL="http://127.0.0.1:$PREFERRED_PORT"
      [ -n "${URL:-}" ] && instance_running "$URL" && break
      URL=""
    done
    if [ -n "${URL:-}" ]; then
      echo "Hazır (systemd): $URL"
      echo "Durdur: $DIR/stop.sh"
      open_browser "$URL"
      exit 0
    fi
  fi
fi

if port_busy "$PREFERRED_PORT"; then
  echo "$PREFERRED_PORT dolu; boş bir port seçilecek."
fi

# --- önkoşullar ---
if ! have node; then
  echo "HATA: Node.js 20+ bulunamadı. Kurulum: $DIR/install.sh --install-deps" >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "${NODE_MAJOR:-0}" -lt 20 ]; then
  echo "HATA: Node.js 20+ gerekli (şu an $(node -v))." >&2
  exit 1
fi

if [ ! -x "$ROOT/target/release/goose" ] && ! have goose; then
  if have cargo; then
    echo "goose CLI derleniyor (ilk sefer)…"
    (cd "$ROOT" && cargo build --release -p goose-cli --bin goose)
  else
    echo "HATA: goose ikilisi yok ve cargo bulunamadı. Önce '$DIR/install.sh --install-deps' çalıştırın." >&2
    exit 1
  fi
fi

if [ ! -d "$DIR/node_modules" ] || [ ! -d "$DIR/node_modules/express" ]; then
  echo "Web UI bağımlılıkları kuruluyor…"
  (cd "$DIR" && if [ -f package-lock.json ]; then npm ci --no-audit --no-fund || npm install --no-audit --no-fund; else npm install --no-audit --no-fund; fi)
fi

# --- başlat ---
echo "goose web UI başlatılıyor…"
cd "$DIR"
if have setsid; then
  setsid nohup node server.js >> "$LOG_FILE" 2>&1 < /dev/null &
else
  nohup node server.js >> "$LOG_FILE" 2>&1 < /dev/null &
fi
echo $! > "$PID_FILE"

URL=""
for _ in $(seq 1 80); do
  sleep 0.5
  URL="$(web_url_from_log)"
  if [ -n "$URL" ] && instance_running "$URL"; then
    break
  fi
  URL=""
done

if [ -z "$URL" ]; then
  echo "Başlatılamadı. Son log satırları:" >&2
  tail -n 25 "$LOG_FILE" >&2 || true
  exit 1
fi

WEBPORT="${URL##*:}"
RPID="$(pids_on_port "$WEBPORT" || true)"
[ -n "${RPID:-}" ] && echo "$RPID" > "$PID_FILE"

echo "Hazır:  $URL"
echo "Durdur: $DIR/stop.sh"
open_browser "$URL"
