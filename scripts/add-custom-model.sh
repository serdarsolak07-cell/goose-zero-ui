#!/usr/bin/env bash
# ==============================================================================
# Add custom models to goose providers (Unsloth, FreeLLMAPI, or any OpenAI-compatible)
# ==============================================================================

set -euo pipefail

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

log_info() { echo -e "${BLUE}[INFO]${NC} $*"; }
log_success() { echo -e "${GREEN}[SUCCESS]${NC} $*"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_error() { echo -e "${RED}[ERROR]${NC} $*"; }

GOOSE_CONFIG_DIR="${GOOSE_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/goose}"
CUSTOM_PROVIDERS_DIR="$GOOSE_CONFIG_DIR/custom_providers"

show_help() {
    cat <<EOF
Usage: $0 [options] <provider> <model-id> [display-name]

Add a custom model to a goose provider configuration.

Arguments:
  provider      Provider name (unsloth, freellmapi, or custom provider ID)
  model-id      Model identifier (e.g., "my-custom-model", "org/model-name")
  display-name  Optional display name (defaults to model-id)

Options:
  -c, --context LIMIT     Context window limit (default: 131072)
  -v, --vision            Enable vision support
  -r, --reasoning         Enable reasoning/thinking support
  -p, --provider-base URL Override provider base URL
  -l, --list              List models in provider
  -h, --help              Show this help

Examples:
  $0 unsloth my-fine-tuned-model "My Fine-tuned Model"
  $0 freellmapi custom/llama-3.1-8b --vision --context 128000
  $0 custom_my_provider org/model-name --reasoning
  $0 unsloth --list
EOF
}

list_models() {
    local provider="$1"
    local provider_file="$CUSTOM_PROVIDERS_DIR/${provider}.json"

    if [[ ! -f "$provider_file" ]]; then
        # Try with custom_ prefix
        provider_file="$CUSTOM_PROVIDERS_DIR/custom_${provider}.json"
    fi

    if [[ ! -f "$provider_file" ]]; then
        log_error "Provider not found: $provider"
        log_info "Available providers:"
        ls "$CUSTOM_PROVIDERS_DIR"/*.json 2>/dev/null | xargs -n1 basename | sed 's/\.json$//' | sed 's/^/  /'
        exit 1
    fi

    log_info "Models in $provider:"
    jq -r '.models[] | "\(.name) (ctx: \(.context_limit), vision: \(.supports_vision), reasoning: \(.reasoning))"' "$provider_file"
}

add_model() {
    local provider="$1"
    local model_id="$2"
    local display_name="${3:-$model_id}"
    local context_limit="${CONTEXT_LIMIT:-131072}"
    local supports_vision="${SUPPORTS_VISION:-false}"
    local reasoning="${REASONING:-false}"

    local provider_file="$CUSTOM_PROVIDERS_DIR/${provider}.json"
    if [[ ! -f "$provider_file" ]]; then
        provider_file="$CUSTOM_PROVIDERS_DIR/custom_${provider}.json"
    fi

    if [[ ! -f "$provider_file" ]]; then
        log_error "Provider not found: $provider"
        log_info "Available providers:"
        ls "$CUSTOM_PROVIDERS_DIR"/*.json 2>/dev/null | xargs -n1 basename | sed 's/\.json$//' | sed 's/^/  /'
        exit 1
    fi

    log_info "Adding model '$model_id' to provider '$provider'..."

    # Create model object
    local model_json=$(jq -n \
        --arg name "$model_id" \
        --argjson context_limit "$context_limit" \
        --argjson supports_vision "$supports_vision" \
        --argjson reasoning "$reasoning" \
        '{name: $name, context_limit: $context_limit, supports_vision: $supports_vision, reasoning: $reasoning}')

    # Add to provider config
    jq --argjson model "$model_json" '.models += [$model]' "$provider_file" > "${provider_file}.tmp"
    mv "${provider_file}.tmp" "$provider_file"

    log_success "Added model '$model_id' to $provider"
    log_info "Restart goose to load the new model"
}

main() {
    local provider=""
    local model_id=""
    local display_name=""
    local list_mode=false

    while [[ $# -gt 0 ]]; do
        case $1 in
            -c|--context)
                CONTEXT_LIMIT="$2"
                shift 2
                ;;
            -v|--vision)
                SUPPORTS_VISION=true
                shift
                ;;
            -r|--reasoning)
                REASONING=true
                shift
                ;;
            -p|--provider-base)
                PROVIDER_BASE="$2"
                shift 2
                ;;
            -l|--list)
                list_mode=true
                shift
                ;;
            -h|--help)
                show_help
                exit 0
                ;;
            -*)
                log_error "Unknown option: $1"
                show_help
                exit 1
                ;;
            *)
                if [[ -z "$provider" ]]; then
                    provider="$1"
                elif [[ -z "$model_id" ]]; then
                    model_id="$1"
                elif [[ -z "$display_name" ]]; then
                    display_name="$1"
                fi
                shift
                ;;
        esac
    done

    if [[ "$list_mode" ]]; then
        if [[ -z "$provider" ]]; then
            log_error "Provider required for --list"
            exit 1
        fi
        list_models "$provider"
        exit 0
    fi

    if [[ -z "$provider" || -z "$model_id" ]]; then
        log_error "Provider and model-id are required"
        show_help
        exit 1
    fi

    add_model "$provider" "$model_id" "$display_name"
}

main "$@"