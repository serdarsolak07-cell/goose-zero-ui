#!/usr/bin/env bash
# goose run helper script
# Usage: ./run.sh [cli|gui|acp] [args...]

set -euo pipefail

GOOSE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLI_BIN="$GOOSE_DIR/target/release/goose"
GUI_BIN="$GOOSE_DIR/ui/desktop/out/goose-linux-x64/goose"
WEB_DIR="$GOOSE_DIR/web-ui"

show_help() {
    cat <<EOF
Usage: $0 [mode] [args...]

Modes:
  cli     Run goose CLI (default)
  gui     Run goose Desktop GUI
  web     Run goose Web UI (browser interface with settings)
  acp     Run goose as ACP server (for external clients)
  build   Build CLI and/or Desktop app
  install Install system-wide (requires sudo)
  help    Show this help

Examples:
  $0                    # Run CLI
  $0 web                # Web UI (prints its URL)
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
    web)
        if [[ ! -f "$CLI_BIN" ]]; then
            echo "CLI not built. Building first..."
            build_cli
        fi
        if [[ ! -d "$WEB_DIR/node_modules" ]]; then
            echo "Installing web UI dependencies..."
            (cd "$WEB_DIR" && npm install)
        fi
        exec node "$WEB_DIR/server.js"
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