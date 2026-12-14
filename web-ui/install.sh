#!/usr/bin/env bash
# ==============================================================================
# goose Web UI — otomatik kurulum (Linux / macOS)
#
#   ./install.sh                 kurulumu yap (idempotent)
#   ./install.sh --install-deps  eksik sistem bağımlılıklarını da kurmaya çalış
#   ./install.sh --start         kurulumdan sonra arayüzü başlat
#   ./install.sh --service       açılışta hazır olsun diye systemd --user servisi kur
#   ./install.sh --check         sadece ortamı denetle, hiçbir şey değiştirme
#   ./install.sh --uninstall     kısayolları/ikonları kaldır (veriler kalır)
# ==============================================================================
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$DIR")"
OS="$(uname -s)"

DO_DEPS=0; DO_START=0; CHECK_ONLY=0; UNINSTALL=0; DO_SERVICE=0
for arg in "$@"; do
  case "$arg" in
    --install-deps) DO_DEPS=1 ;;
    --start) DO_START=1 ;;
    --service) DO_SERVICE=1 ;;
    --check) CHECK_ONLY=1 ;;
    --uninstall) UNINSTALL=1 ;;
    -h|--help)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) echo "Bilinmeyen seçenek: $arg (--help)" >&2; exit 2 ;;
  esac
done

if [ -t 1 ]; then
  B=$'\033[0;34m'; G=$'\033[0;32m'; Y=$'\033[0;33m'; R=$'\033[0;31m'; N=$'\033[0m'
else
  B=""; G=""; Y=""; R=""; N=""
fi
info() { printf '%s[bilgi]%s %s\n' "$B" "$N" "$*"; }
ok()   { printf '%s[hazır]%s %s\n' "$G" "$N" "$*"; }
warn() { printf '%s[uyarı]%s %s\n' "$Y" "$N" "$*"; }
fail() { printf '%s[hata]%s %s\n' "$R" "$N" "$*" >&2; }

have() { command -v "$1" >/dev/null 2>&1; }

SERVICE_UNIT="$HOME/.config/systemd/user/goose-web-ui.service"

install_systemd_service() {
  if [ "$OS" != "Linux" ]; then
    warn "systemd servisi yalnızca Linux'ta kurulur (macOS: ./install.sh --start veya LaunchAgent)."
    return 0
  fi
  if ! have systemctl; then
    warn "systemctl bulunamadı; servis kurulmadı."
    return 0
  fi
  local node_bin
  node_bin="$(command -v node)"
  mkdir -p "$(dirname "$SERVICE_UNIT")"
  cat > "$SERVICE_UNIT" <<UNIT
[Unit]
Description=goose Web UI
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$DIR
ExecStart=$node_bin server.js
Restart=on-failure
RestartSec=3
Environment=NODE_ENV=production

[Install]
WantedBy=default.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable --now goose-web-ui.service
  ok "systemd --user servisi kuruldu ve başlatıldı: goose-web-ui.service"

  if have loginctl && ! loginctl show-user "$(id -un)" -p Linger 2>/dev/null | grep -q 'Linger=yes'; then
    if loginctl enable-linger "$(id -un)" 2>/dev/null; then
      ok "Oturum açmadan da çalışsın diye linger açıldı."
    else
      warn "Linger açılamadı; arayüz yalnız giriş yaptığınızda başlar (elle: sudo loginctl enable-linger $(id -un))."
    fi
  fi
  info "Durum: systemctl --user status goose-web-ui · Günlük: journalctl --user -u goose-web-ui -f"
}

uninstall() {
  if [ -f "$SERVICE_UNIT" ] && have systemctl; then
    info "systemd --user servisi kaldırılıyor…"
    systemctl --user disable --now goose-web-ui.service 2>/dev/null || true
    rm -f "$SERVICE_UNIT"
    systemctl --user daemon-reload 2>/dev/null || true
  fi
  info "Kısayollar kaldırılıyor…"
  rm -f "$HOME/.local/share/applications/goose-web-ui.desktop" 2>/dev/null || true
  rm -f "$HOME/Desktop/goose-web-ui.desktop" 2>/dev/null || true
  rm -f "$HOME/Desktop/goose Web UI.command" 2>/dev/null || true
  rm -f "$HOME/Applications/goose Web UI.command" 2>/dev/null || true
  rm -f "$HOME/.local/share/icons/goose-web-ui.svg" 2>/dev/null || true
  rm -f "$HOME/.local/bin/goose-web-ui" 2>/dev/null || true
  ok "Kısayollar kaldırıldı. (web-ui/data ve node_modules korundu)"
}

node_major() { node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }

distro_id() {
  [ -f /etc/os-release ] || { echo unknown; return; }
  # shellcheck disable=SC1091
  . /etc/os-release
  echo "${ID:-unknown}"
}

install_linux_deps() {
  local id; id="$(distro_id)"
  info "Linux dağıtımı: $id"
  case "$id" in
    ubuntu|debian|linuxmint|pop|elementary|zorin|kali)
      have sudo || { fail "sudo yok; bağımlılıkları elle kurun."; return 1; }
      sudo apt-get update
      sudo apt-get install -y curl ca-certificates build-essential pkg-config libssl-dev nodejs npm
      ;;
    fedora|rhel|centos|rocky|almalinux)
      sudo dnf install -y curl gcc gcc-c++ make pkgconf-pkg-config openssl-devel nodejs npm
      ;;
    arch|manjaro|endeavouros|garuda)
      sudo pacman -S --needed --noconfirm curl base-devel openssl nodejs npm
      ;;
    opensuse*|sles)
      sudo zypper install -y curl gcc gcc-c++ make pkg-config libopenssl-devel nodejs20 npm20 || \
        sudo zypper install -y nodejs npm
      ;;
    alpine)
      sudo apk add --no-cache curl build-base openssl-dev nodejs npm
      ;;
    *)
      warn "Bilinmeyen dağıtım ($id). Node.js 20+, npm, curl ve Rust'ı elle kurun."
      ;;
  esac
}

install_macos_deps() {
  if ! have brew; then
    fail "Homebrew bulunamadı. https://brew.sh üzerinden kurup tekrar deneyin."
    return 1
  fi
  brew install node curl openssl@3 pkg-config
}

install_rust() {
  if have cargo; then return 0; fi
  if [ "$DO_DEPS" = "1" ]; then
    info "Rust (rustup) kuruluyor…"
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
    # shellcheck disable=SC1091
    [ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
  fi
  have cargo
}

build_goose() {
  local exe="goose"
  [ -x "$ROOT/target/release/$exe" ] && return 0
  if have goose; then
    ok "goose CLI PATH'te bulundu: $(command -v goose)"
    return 0
  fi
  if ! install_rust; then
    fail "goose ikilisi yok ve Rust bulunamadı. '--install-deps' ile tekrar deneyin ya da: curl https://sh.rustup.rs -sSf | sh"
    return 1
  fi
  info "goose CLI derleniyor (birkaç dakika sürebilir)…"
  (cd "$ROOT" && cargo build --release -p goose-cli --bin goose)
  ok "Derlendi: $ROOT/target/release/goose"
}

install_node_deps() {
  if [ -d "$DIR/node_modules/express" ] && [ -d "$DIR/node_modules/ws" ]; then
    ok "Node bağımlılıkları zaten kurulu."
    return 0
  fi
  info "Node bağımlılıkları kuruluyor…"
  (cd "$DIR" && if [ -f package-lock.json ]; then npm ci --no-audit --no-fund || npm install --no-audit --no-fund; else npm install --no-audit --no-fund; fi)
  ok "Node bağımlılıkları hazır."
}

write_linux_launchers() {
  local icon_dir="$HOME/.local/share/icons"
  local app_dir="$HOME/.local/share/applications"
  mkdir -p "$icon_dir" "$app_dir" "$HOME/.local/bin"
  cat > "$icon_dir/goose-web-ui.svg" <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#0f1011"/>
  <path d="M32 8 12 19.5v25L32 56l20-11.5v-25L32 8Z" fill="none" stroke="#828fff" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="32" cy="32" r="6" fill="#5e6ad2"/>
</svg>
SVG
  cat > "$app_dir/goose-web-ui.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=goose Web UI
Comment=goose yapay zekâ ajanı için web arayüzü
Exec=$DIR/start.sh
Icon=$icon_dir/goose-web-ui.svg
Terminal=false
Categories=Development;Utility;
StartupNotify=false
DESKTOP
  chmod +x "$app_dir/goose-web-ui.desktop"

  local desktop_dir=""
  if [ -f "$HOME/.config/user-dirs.dirs" ]; then
    desktop_dir="$(. "$HOME/.config/user-dirs.dirs" >/dev/null 2>&1; echo "${XDG_DESKTOP_DIR:-}")"
    desktop_dir="${desktop_dir/#\$HOME/$HOME}"
  fi
  [ -z "$desktop_dir" ] && desktop_dir="$HOME/Desktop"
  if [ -d "$desktop_dir" ]; then
    cp "$app_dir/goose-web-ui.desktop" "$desktop_dir/goose-web-ui.desktop"
    chmod +x "$desktop_dir/goose-web-ui.desktop"
    have gio && gio set "$desktop_dir/goose-web-ui.desktop" metadata::trusted true 2>/dev/null || true
    ok "Masaüstü kısayolu: $desktop_dir/goose-web-ui.desktop"
  fi
  ln -sf "$DIR/start.sh" "$HOME/.local/bin/goose-web-ui"
  ok "Uygulama menüsü kaydı: goose Web UI"
  ok "Terminal komutu: goose-web-ui (~/.local/bin)"
}

write_macos_launchers() {
  local apps="$HOME/Applications"
  mkdir -p "$apps" "$HOME/.local/bin"
  cat > "$apps/goose Web UI.command" <<CMD
#!/usr/bin/env bash
exec "$DIR/start.sh"
CMD
  chmod +x "$apps/goose Web UI.command"
  if [ -d "$HOME/Desktop" ]; then
    ln -sf "$apps/goose Web UI.command" "$HOME/Desktop/goose Web UI.command"
  fi
  ln -sf "$DIR/start.sh" "$HOME/.local/bin/goose-web-ui"
  ok "Başlatıcı: $apps/goose Web UI.command"
  ok "Terminal komutu: goose-web-ui (~/.local/bin)"
}

if [ "$UNINSTALL" = "1" ]; then
  uninstall
  exit 0
fi

echo "goose Web UI kurulumu — $OS"
echo "Dizin: $DIR"

if [ "$CHECK_ONLY" = "1" ]; then
  echo
  printf '  %-22s %s\n' "İşletim sistemi" "$OS $(uname -m)"
  if have node; then printf '  %-22s %s\n' "Node.js" "$(node -v)"; else printf '  %-22s %s\n' "Node.js" "YOK (20+ gerekli)"; fi
  if have npm; then printf '  %-22s %s\n' "npm" "$(npm -v)"; else printf '  %-22s %s\n' "npm" "YOK"; fi
  if have cargo; then printf '  %-22s %s\n' "cargo" "$(cargo --version 2>/dev/null)"; else printf '  %-22s %s\n' "cargo" "YOK (goose derlemek için gerekir)"; fi
  if [ -x "$ROOT/target/release/goose" ]; then printf '  %-22s %s\n' "goose ikilisi" "$ROOT/target/release/goose"; elif have goose; then printf '  %-22s %s\n' "goose ikilisi" "$(command -v goose)"; else printf '  %-22s %s\n' "goose ikilisi" "YOK"; fi
  if [ -d "$DIR/node_modules/express" ]; then printf '  %-22s %s\n' "Node bağımlılıkları" "kurulu"; else printf '  %-22s %s\n' "Node bağımlılıkları" "eksik (npm install)"; fi
  [ -f "$HOME/.local/share/applications/goose-web-ui.desktop" ] && printf '  %-22s %s\n' "Kısayol" "kurulu" || printf '  %-22s %s\n' "Kısayol" "yok"
  if [ -f "$SERVICE_UNIT" ] && have systemctl; then
    printf '  %-22s %s\n' "systemd servisi" "$(systemctl --user is-enabled goose-web-ui.service 2>/dev/null || echo bilinmiyor) / $(systemctl --user is-active goose-web-ui.service 2>/dev/null || echo bilinmiyor)"
  else
    printf '  %-22s %s\n' "systemd servisi" "yok"
  fi
  exit 0
fi

# 1) sistem bağımlılıkları
if ! have node || [ "$(node_major)" -lt 20 ]; then
  warn "Node.js 20+ bulunamadı veya eski."
  if [ "$DO_DEPS" = "1" ]; then
    case "$OS" in
      Darwin) install_macos_deps ;;
      *) install_linux_deps ;;
    esac
    hash -r
  else
    fail "Node.js 20+ gerekli. '--install-deps' ile tekrar deneyin."
    case "$OS" in
      Darwin) echo "  brew install node" ;;
      *) echo "  Ubuntu/Debian: sudo apt install nodejs npm · Fedora: sudo dnf install nodejs npm" ;;
    esac
    exit 1
  fi
fi
if ! have node || [ "$(node_major)" -lt 20 ]; then
  fail "Node.js hâlâ 20+ değil ($(node -v 2>/dev/null || echo yok)). Dağıtım paketi eskiyse nvm veya NodeSource kullanın."
  exit 1
fi
ok "Node.js $(node -v)"

# 2) goose + node bağımlılıkları
build_goose
install_node_deps

# 3) veri dizini
mkdir -p "$DIR/data"
chmod +x "$DIR/start.sh" "$DIR/stop.sh" 2>/dev/null || true

# 4) kısayollar
case "$OS" in
  Darwin) write_macos_launchers ;;
  *) write_linux_launchers ;;
esac

# 5) systemd --user servisi (istenirse)
[ "$DO_SERVICE" = "1" ] && install_systemd_service

# 6) özet
echo
ok "Kurulum tamam."
echo "  Başlat:  $DIR/start.sh"
echo "  Durdur:  $DIR/stop.sh"
echo "  Denetle: $DIR/install.sh --check"
echo "  Açılışta hazır: $DIR/install.sh --service"

if [ "$DO_START" = "1" ]; then
  echo
  "$DIR/start.sh"
fi
