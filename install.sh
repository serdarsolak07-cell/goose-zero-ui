#!/usr/bin/env bash
# ==============================================================================
# goose Auto-Install Script for Linux
# Installs dependencies, builds goose CLI and Desktop app from source
# ==============================================================================

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
GOOSE_DIR="${GOOSE_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
BUILD_DESKTOP="${BUILD_DESKTOP:-true}"
INSTALL_SYSTEM="${INSTALL_SYSTEM:-false}"
SKIP_DEPS="${SKIP_DEPS:-false}"

log_info() { echo -e "${BLUE}[INFO]${NC} $*"; }
log_success() { echo -e "${GREEN}[SUCCESS]${NC} $*"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_error() { echo -e "${RED}[ERROR]${NC} $*"; }

detect_distro() {
    if [[ -f /etc/os-release ]]; then
        . /etc/os-release
        echo "$ID"
    else
        echo "unknown"
    fi
}

install_system_deps() {
    local distro=$(detect_distro)
    log_info "Detected distro: $distro"
    log_info "Installing system dependencies..."

    case "$distro" in
        ubuntu|debian|linuxmint|pop|elementary|zorin)
            sudo apt update
            sudo apt install -y dpkg fakeroot build-essential clang \
                libxcb1-dev libxcb-util-dev protobuf-compiler \
                libvulkan-dev libvulkan1 glslc \
                curl git pkg-config libssl-dev
            ;;
        arch|manjaro|endeavouros|garuda)
            sudo pacman -S --needed --noconfirm dpkg fakeroot base-devel \
                vulkan-headers vulkan-icd-loader shaderc \
                curl git pkg-config openssl
            ;;
        fedora|rhel|centos|rocky|almalinux)
            sudo dnf install -y dpkg-dev fakeroot gcc gcc-c++ make \
                libxcb-devel vulkan-headers vulkan-loader glslc \
                curl git pkg-config openssl-devel
            ;;
        opensuse*)
            sudo zypper install -y dpkg fakeroot gcc gcc-c++ make \
                vulkan-headers vulkan-loader glslc \
                curl git pkg-config libopenssl-devel
            ;;
        *)
            log_warn "Unknown distro: $distro. Please install dependencies manually:"
            log_warn "  - dpkg, fakeroot, build-essential/gcc/make"
            log_warn "  - libxcb-dev, vulkan-headers, glslc"
            log_warn "  - Rust (via rustup), Node.js 22+, pnpm 10+, just"
            ;;
    esac
}

install_rust() {
    if command -v cargo &>/dev/null; then
        log_info "Rust already installed: $(cargo --version)"
        return
    fi
    log_info "Installing Rust via rustup..."
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
    source "$HOME/.cargo/env"
    log_success "Rust installed: $(cargo --version)"
}

install_node() {
    if command -v node &>/dev/null; then
        local node_version=$(node --version | sed 's/v//' | cut -d. -f1)
        if [[ $node_version -ge 22 ]]; then
            log_info "Node.js already installed: $(node --version)"
            return
        fi
        log_warn "Node.js version too old: $(node --version), need 22+"
    fi
    log_info "Installing Node.js 22 via nvm..."
    export NVM_DIR="$HOME/.nvm"
    if [[ ! -s "$NVM_DIR/nvm.sh" ]]; then
        curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
    fi
    source "$NVM_DIR/nvm.sh"
    nvm install 22
    nvm use 22
    nvm alias default 22
    log_success "Node.js installed: $(node --version)"
}

install_pnpm() {
    if command -v pnpm &>/dev/null; then
        local pnpm_version=$(pnpm --version | cut -d. -f1)
        if [[ $pnpm_version -ge 10 ]]; then
            log_info "pnpm already installed: $(pnpm --version)"
            return
        fi
    fi
    log_info "Installing pnpm 10+..."
    npm install -g pnpm@10
    log_success "pnpm installed: $(pnpm --version)"
}

install_just() {
    if command -v just &>/dev/null; then
        log_info "just already installed: $(just --version)"
        return
    fi
    log_info "Installing just..."
    cargo install just
    log_success "just installed: $(just --version)"
}

build_goose_cli() {
    log_info "Building goose CLI..."
    cd "$GOOSE_DIR"
    cargo build --release -p goose-cli --bin goose
    log_success "goose CLI built at: $GOOSE_DIR/target/release/goose"
}

build_desktop_app() {
    if [[ "$BUILD_DESKTOP" != "true" ]]; then
        log_info "Skipping desktop app build (BUILD_DESKTOP=false)"
        return
    fi

    log_info "Building goose Desktop app..."
    cd "$GOOSE_DIR/ui/desktop"

    # Copy the goose binary to the expected location
    mkdir -p src/bin
    cp "$GOOSE_DIR/target/release/goose" src/bin/

    log_info "Installing npm dependencies..."
    pnpm install

    log_info "Building ZIP distribution..."
    pnpm run make --targets=@electron-forge/maker-zip

    local output_dir="$GOOSE_DIR/ui/desktop/out/make/zip/linux/x64"
    if [[ -d "$output_dir" ]]; then
        local zip_file=$(ls "$output_dir"/goose-linux-x64-*.zip 2>/dev/null | head -1)
        if [[ -n "$zip_file" ]]; then
            log_success "Desktop app built: $zip_file"
            echo "$zip_file" > "$GOOSE_DIR/.last_desktop_build"
        fi
    fi
}

install_system_wide() {
    if [[ "$INSTALL_SYSTEM" != "true" ]]; then
        log_info "Skipping system-wide install (INSTALL_SYSTEM=false)"
        log_info "To install system-wide, run: INSTALL_SYSTEM=true $0"
        return
    fi

    log_info "Installing goose system-wide..."

    # Install CLI
    sudo cp "$GOOSE_DIR/target/release/goose" /usr/local/bin/goose
    log_success "CLI installed to /usr/local/bin/goose"

    # Install Desktop app if built
    if [[ -f "$GOOSE_DIR/.last_desktop_build" ]]; then
        local zip_file=$(cat "$GOOSE_DIR/.last_desktop_build")
        local extract_dir="/opt/goose"
        sudo rm -rf "$extract_dir"
        sudo mkdir -p "$extract_dir"
        sudo unzip -q "$zip_file" -d "$extract_dir"
        sudo ln -sf "$extract_dir/goose" /usr/local/bin/goose-gui

        # Create desktop entry
        sudo tee /usr/share/applications/goose.desktop > /dev/null <<EOF
[Desktop Entry]
Name=goose AI Agent
Comment=Local AI agent for development tasks
Exec=$extract_dir/goose %U
Icon=$extract_dir/resources/app.asar.unpacked/src/images/icon.png
Terminal=false
Type=Application
Categories=Development;Utility;
StartupNotify=true
MimeType=x-scheme-handler/goose
EOF
        log_success "Desktop app installed to $extract_dir"
        log_success "Desktop entry created"
    fi
}

create_run_script() {
    log_info "Creating run.sh helper script..."
    cat > "$GOOSE_DIR/run.sh" <<'RUNEOF'
#!/usr/bin/env bash
# goose run helper script
# Usage: ./run.sh [cli|gui|acp] [args...]

set -euo pipefail

GOOSE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLI_BIN="$GOOSE_DIR/target/release/goose"
GUI_BIN="$GOOSE_DIR/ui/desktop/out/goose-linux-x64/goose"

show_help() {
    cat <<EOF
Usage: $0 [mode] [args...]

Modes:
  cli     Run goose CLI (default)
  gui     Run goose Desktop GUI
  acp     Run goose as ACP server (for external clients)
  build   Build CLI and/or Desktop app
  install Install system-wide (requires sudo)
  help    Show this help

Examples:
  $0                    # Run CLI
  $0 cli --help         # CLI help
  $0 gui                # Run Desktop app
  $0 acp                # Start ACP server
  $0 build              # Build CLI
  $0 build gui          # Build Desktop app
  $0 install            # Install system-wide
EOF
}

build_cli() {
    echo "Building goose CLI..."
    cd "$GOOSE_DIR"
    cargo build --release -p goose-cli --bin goose
    echo "Built: $CLI_BIN"
}

build_gui() {
    echo "Building goose Desktop app..."
    cd "$GOOSE_DIR/ui/desktop"
    mkdir -p src/bin
    cp "$GOOSE_DIR/target/release/goose" src/bin/
    pnpm install
    pnpm run make --targets=@electron-forge/maker-zip
    echo "Desktop app built in out/make/zip/linux/x64/"
}

mode="${1:-cli}"
shift || true

case "$mode" in
    cli)
        if [[ ! -f "$CLI_BIN" ]]; then
            echo "CLI not built. Building first..."
            build_cli
        fi
        exec "$CLI_BIN" "$@"
        ;;
    gui)
        if [[ ! -f "$GUI_BIN" ]]; then
            echo "GUI not built. Building first..."
            build_gui
            # Find the extracted binary
            GUI_BIN=$(find "$GOOSE_DIR/ui/desktop/out" -name "goose" -type f | head -1)
        fi
        exec "$GUI_BIN" "$@"
        ;;
    acp)
        if [[ ! -f "$CLI_BIN" ]]; then
            echo "CLI not built. Building first..."
            build_cli
        fi
        exec "$CLI_BIN" acp "$@"
        ;;
    build)
        target="${1:-cli}"
        case "$target" in
            cli) build_cli ;;
            gui) build_cli && build_gui ;;
            *) echo "Unknown build target: $target (cli|gui)"; exit 1 ;;
        esac
        ;;
    install)
        sudo cp "$CLI_BIN" /usr/local/bin/goose
        echo "CLI installed to /usr/local/bin/goose"
        if [[ -f "$GUI_BIN" ]]; then
            sudo mkdir -p /opt/goose
            sudo cp -r "$(dirname "$GUI_BIN")"/* /opt/goose/
            sudo ln -sf /opt/goose/goose /usr/local/bin/goose-gui
            echo "GUI installed to /opt/goose"
        fi
        ;;
    help|--help|-h)
        show_help
        ;;
    *)
        echo "Unknown mode: $mode"
        show_help
        exit 1
        ;;
esac
RUNEOF
    chmod +x "$GOOSE_DIR/run.sh"
    log_success "Created run.sh at $GOOSE_DIR/run.sh"
}

setup_unsloth_integration() {
    log_info "Setting up Unsloth API integration..."

    # Create a configuration example for OpenAI-compatible provider (Unsloth/FreeLLMAPI)
    cat > "$GOOSE_DIR/unsloth-config.example.toml" <<'TOMLEOF'
# goose configuration for Unsloth / FreeLLMAPI OpenAI-compatible endpoints
# Copy this to ~/.config/goose/config.toml or use environment variables

[providers.unsloth]
# Unsloth local API (OpenAI-compatible)
# Default: http://localhost:8888/v1
api_base = "http://localhost:8888/v1"
api_key = "unsloth"  # Unsloth accepts any non-empty key
model = "unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_XL"

[providers.freellmapi]
# FreeLLMAPI local instance
# Default: http://localhost:8080/v1
api_base = "http://localhost:8080/v1"
api_key = "freellmapi"  # FreeLLMAPI accepts any non-empty key
# Model will be selected from FreeLLMAPI's model list

[providers.openrouter]
# Optional: OpenRouter as fallback
# api_key = "sk-or-..."
# model = "openrouter/auto"
TOMLEOF
    log_success "Created unsloth-config.example.toml"

    # Create a provider registration script for goose
    cat > "$GOOSE_DIR/scripts/register-unsloth-provider.sh" <<'SCRIPTEOF'
#!/usr/bin/env bash
# Register Unsloth/FreeLLMAPI as OpenAI-compatible providers in goose

set -euo pipefail

CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/goose"
mkdir -p "$CONFIG_DIR"

cat > "$CONFIG_DIR/providers.toml" <<'TOML'
# Providers configuration for goose
# This file is loaded on startup

[[providers]]
name = "unsloth"
type = "openai_compatible"
api_base = "http://localhost:8888/v1"
api_key = "unsloth"
default_model = "unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_XL"
models = [
  "unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_XL",
  "unsloth/Qwen3.8-14B-GGUF:UD-Q4_K_XL",
  "unsloth/GLM-5.3-Flash-GGUF:UD-Q4_K_XL",
  "unsloth/Kimi-K3-GGUF:UD-Q4_K_XL",
  "unsloth/DeepSeek-V4-GGUF:UD-Q4_K_XL",
]

[[providers]]
name = "freellmapi"
type = "openai_compatible"
api_base = "http://localhost:8080/v1"
api_key = "freellmapi"
# Models are fetched dynamically from /v1/models endpoint
TOML

echo "Provider config written to $CONFIG_DIR/providers.toml"
echo "Restart goose to load the new providers."
SCRIPTEOF
    chmod +x "$GOOSE_DIR/scripts/register-unsloth-provider.sh"
    log_success "Created register-unsloth-provider.sh"
}

create_freellmapi_model_fetcher() {
    log_info "Creating FreeLLMAPI model fetcher script..."

    cat > "$GOOSE_DIR/scripts/fetch-freellmapi-models.sh" <<'SCRIPTEOF'
#!/usr/bin/env bash
# Fetch models from FreeLLMAPI and output as JSON for goose consumption

set -euo pipefail

FREELLM_API="${FREELLM_API:-http://localhost:3001/v1}"
OUTPUT_FILE="${1:-/tmp/freellmapi-models.json}"

echo "Fetching models from $FREELLM_API/models..."

if ! curl -sf "$FREELLM_API/models" | jq '.data | map({id: .id, name: .id, provider: "freellmapi"})' > "$OUTPUT_FILE"; then
    echo "Error: Failed to fetch models from FreeLLMAPI" >&2
    exit 1
fi

MODEL_COUNT=$(jq 'length' "$OUTPUT_FILE")
echo "Fetched $MODEL_COUNT models from FreeLLMAPI"
echo "Saved to: $OUTPUT_FILE"
cat "$OUTPUT_FILE"
SCRIPTEOF
    chmod +x "$GOOSE_DIR/scripts/fetch-freellmapi-models.sh"
    log_success "Created fetch-freellmapi-models.sh"
}

create_model_sync_service() {
    log_info "Creating model sync service (systemd user timer)..."

    mkdir -p "$HOME/.config/systemd/user"

    cat > "$HOME/.config/systemd/user/goose-model-sync.service" <<SERVICE_EOF
[Unit]
Description=Sync goose models from FreeLLMAPI
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=$GOOSE_DIR/scripts/fetch-freellmapi-models.sh
Environment=FREELLM_API=\${FREELLM_API:-http://localhost:3001/v1}
SERVICE_EOF

    cat > "$HOME/.config/systemd/user/goose-model-sync.timer" <<'TIMER_EOF'
[Unit]
Description=Sync goose models from FreeLLMAPI every hour

[Timer]
OnBootSec=5min
OnUnitActiveSec=1h
Persistent=true

[Install]
WantedBy=timers.target
TIMER_EOF

    systemctl --user daemon-reload
    log_success "Created systemd user service and timer for model sync"
    log_info "Enable with: systemctl --user enable --now goose-model-sync.timer"
}

install_web_ui() {
    if [[ -f "$GOOSE_DIR/web-ui/install.sh" ]]; then
        log_info "Installing goose Web UI..."
        ( cd "$GOOSE_DIR/web-ui" && bash ./install.sh )
    else
        log_warn "web-ui/install.sh not found; skipping web UI setup"
    fi
}

main() {
    echo "=============================================================================="
    echo "  goose Auto-Install Script"
    echo "=============================================================================="
    echo

    cd "$GOOSE_DIR"

    if [[ "$SKIP_DEPS" != "true" ]]; then
        install_system_deps
        install_rust
        install_node
        install_pnpm
        install_just
    else
        log_info "Skipping dependency installation (SKIP_DEPS=true)"
    fi

    build_goose_cli
    build_desktop_app
    create_run_script
    setup_unsloth_integration
    create_freellmapi_model_fetcher
    create_model_sync_service
    install_web_ui
    install_system_wide

    echo
    echo "=============================================================================="
    log_success "Installation complete!"
    echo "=============================================================================="
    echo
    echo "Next steps:"
    echo "  1. Run goose CLI:     ./run.sh cli"
    echo "  2. Run goose GUI:     ./run.sh gui"
    echo "  3. Run ACP server:    ./run.sh acp"
    echo "  4. Register Unsloth/FreeLLMAPI providers:"
    echo "     ./scripts/register-unsloth-provider.sh"
    echo "  5. Fetch FreeLLMAPI models:"
    echo "     ./scripts/fetch-freellmapi-models.sh"
    echo "  6. Start the Web UI:  ./web-ui/start.sh"
    echo "  7. Enable auto model sync:"
    echo "     systemctl --user enable --now goose-model-sync.timer"
    echo
    echo "Configuration examples in: unsloth-config.example.toml"
}

main "$@"