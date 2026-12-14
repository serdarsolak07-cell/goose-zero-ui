#!/usr/bin/env bash
# Install systemd user services for goose model sync

set -euo pipefail

SYSTEMD_USER_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

mkdir -p "$SYSTEMD_USER_DIR"

log_info() { echo -e "\033[0;34m[INFO]\033[0m $*"; }
log_success() { echo -e "\033[0;32m[SUCCESS]\033[0m $*"; }

log_info "Installing systemd user services to $SYSTEMD_USER_DIR"

cp "$SCRIPT_DIR/goose-model-sync.service" "$SYSTEMD_USER_DIR/"
cp "$SCRIPT_DIR/goose-model-sync.timer" "$SYSTEMD_USER_DIR/"

systemctl --user daemon-reload

log_success "Services installed:"
log_success "  goose-model-sync.service"
log_success "  goose-model-sync.timer"
echo
log_info "To enable automatic model sync (runs hourly):"
log_info "  systemctl --user enable --now goose-model-sync.timer"
echo
log_info "To run sync manually:"
log_info "  systemctl --user start goose-model-sync.service"
echo
log_info "To check status:"
log_info "  systemctl --user status goose-model-sync.timer"