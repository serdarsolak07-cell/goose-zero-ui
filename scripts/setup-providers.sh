#!/usr/bin/env bash
# ==============================================================================
# Setup Unsloth and FreeLLMAPI as OpenAI-compatible providers in goose
# This script creates the declarative provider configs in goose's config dir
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

# Configuration
UNSLOTH_API_BASE="${UNSLOTH_API_BASE:-http://localhost:8888/v1}"
FREELLM_API_BASE="${FREELLM_API_BASE:-http://localhost:8080/v1}"
GOOSE_CONFIG_DIR="${GOOSE_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/goose}"
CUSTOM_PROVIDERS_DIR="$GOOSE_CONFIG_DIR/custom_providers"

mkdir -p "$CUSTOM_PROVIDERS_DIR"

# Default Unsloth models (common ones)
UNSLOTH_MODELS=(
    "unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_XL"
    "unsloth/Qwen3.8-14B-GGUF:UD-Q4_K_XL"
    "unsloth/GLM-5.3-Flash-GGUF:UD-Q4_K_XL"
    "unsloth/Kimi-K3-GGUF:UD-Q4_K_XL"
    "unsloth/DeepSeek-V4-GGUF:UD-Q4_K_XL"
    "unsloth/Gemma-4-GGUF:UD-Q4_K_XL"
)

create_unsloth_provider() {
    log_info "Creating Unsloth provider config..."

    local models_json=""
    for model in "${UNSLOTH_MODELS[@]}"; do
        models_json+="{\"name\": \"$model\", \"context_limit\": 131072, \"supports_vision\": false, \"reasoning\": false},"
    done
    models_json="[${models_json%,}]"

    cat > "$CUSTOM_PROVIDERS_DIR/custom_unsloth.json" <<EOF
{
  "name": "custom_unsloth",
  "engine": "openai",
  "display_name": "Unsloth (Local)",
  "description": "Unsloth local OpenAI-compatible API for running and training models",
  "api_key_env": "UNSLOTH_API_KEY",
  "base_url": "$UNSLOTH_API_BASE",
  "models": $models_json,
  "headers": {},
  "session_id_header_override": null,
  "timeout_seconds": 300,
  "supports_streaming": true,
  "requires_auth": false,
  "catalog_provider_id": null,
  "base_path": null,
  "env_vars": [
    {
      "name": "UNSLOTH_API_BASE",
      "required": false,
      "secret": false,
      "primary": null,
      "description": "Unsloth API base URL",
      "default": "http://localhost:8888/v1"
    }
  ],
  "auth": null,
  "dynamic_models": false,
  "skip_canonical_filtering": false,
  "model_doc_link": "https://unsloth.ai/docs/basics/api",
  "setup_steps": [
    "Install Unsloth Desktop from https://unsloth.ai/download",
    "Start Unsloth Studio and enable API server in Settings > API",
    "Default API runs at http://localhost:8888/v1",
    "Any non-empty API key works (e.g., 'unsloth')"
  ],
  "toolshim": false,
  "preserves_thinking": true,
  "emit_clear_thinking": false,
  "reasoning_format": "none",
  "featured": false,
  "setup": null
}
EOF

    # Store API key in goose config (using secret storage)
    # goose uses its config system for secrets; we'll set it via env var for now
    log_success "Unsloth provider created at $CUSTOM_PROVIDERS_DIR/custom_unsloth.json"
    log_info "Set UNSLOTH_API_KEY environment variable or run 'goose configure' to add it"
}

create_freellmapi_provider() {
    log_info "Creating FreeLLMAPI provider config..."

    # Start with a basic model list; will be updated by sync script
    local models_json='[
      {"name": "auto", "context_limit": 131072, "supports_vision": true, "reasoning": false},
      {"name": "gpt-4o-mini", "context_limit": 128000, "supports_vision": true, "reasoning": false},
      {"name": "gemini-2.0-flash", "context_limit": 1048576, "supports_vision": true, "reasoning": false},
      {"name": "claude-3.5-haiku", "context_limit": 200000, "supports_vision": true, "reasoning": false}
    ]'

    cat > "$CUSTOM_PROVIDERS_DIR/custom_freellmapi.json" <<EOF
{
  "name": "custom_freellmapi",
  "engine": "openai",
  "display_name": "FreeLLMAPI (Local)",
  "description": "FreeLLMAPI local instance - aggregates 87+ free LLM providers behind one OpenAI-compatible endpoint",
  "api_key_env": "FREELLM_API_KEY",
  "base_url": "$FREELLM_API_BASE",
  "models": $models_json,
  "headers": {},
  "session_id_header_override": null,
  "timeout_seconds": 300,
  "supports_streaming": true,
  "requires_auth": false,
  "catalog_provider_id": null,
  "base_path": null,
  "env_vars": [
    {
      "name": "FREELLM_API_BASE",
      "required": false,
      "secret": false,
      "primary": null,
      "description": "FreeLLMAPI base URL",
      "default": "http://localhost:8080/v1"
    }
  ],
  "auth": null,
  "dynamic_models": true,
  "skip_canonical_filtering": false,
  "model_doc_link": "https://freellmapi.co/docs",
  "setup_steps": [
    "Install FreeLLMAPI: https://github.com/tashfeenahmed/freellmapi",
    "Run locally: docker-compose up -d (or npm start in server/)",
    "Default API runs at http://localhost:8080/v1",
    "Add API keys for providers in FreeLLMAPI dashboard at http://localhost:8080",
    "Models are fetched dynamically from /v1/models endpoint"
  ],
  "toolshim": false,
  "preserves_thinking": true,
  "emit_clear_thinking": false,
  "reasoning_format": "none",
  "featured": false,
  "setup": null
}
EOF

    log_success "FreeLLMAPI provider created at $CUSTOM_PROVIDERS_DIR/custom_freellmapi.json"
    log_info "Set FREELLM_API_KEY environment variable or run 'goose configure' to add it"
}

sync_freellmapi_models() {
    log_info "Syncing models from FreeLLMAPI..."

    local models_response
    if ! models_response=$(curl -sf "$FREELLM_API_BASE/models" 2>/dev/null); then
        log_warn "Could not fetch models from FreeLLMAPI at $FREELLM_API_BASE"
        log_warn "Is FreeLLMAPI running? Skipping model sync."
        return 1
    fi

    local model_ids
    model_ids=$(echo "$models_response" | jq -r '.data[]?.id' 2>/dev/null | sort -u)

    if [[ -z "$model_ids" ]]; then
        log_warn "No models found in FreeLLMAPI response"
        return 1
    fi

    log_info "Found models from FreeLLMAPI:"
    echo "$model_ids" | while read -r model; do
        log_info "  - $model"
    done

    # Build models JSON array
    local models_json="["
    while IFS= read -r model_id; do
        [[ -z "$model_id" ]] && continue
        # Determine capabilities based on model name
        local supports_vision=false
        local reasoning=false
        local context_limit=131072

        case "$model_id" in
            *vision*|*vl*|*gpt-4o*|*gemini*|*claude*|*llava*|*pixtral*)
                supports_vision=true
                ;;
        esac

        case "$model_id" in
            *reasoning*|*o1*|*r1*|*qwq*|*deepseek*r1*)
                reasoning=true
                ;;
        esac

        models_json+="{\"name\": \"$model_id\", \"context_limit\": $context_limit, \"supports_vision\": $supports_vision, \"reasoning\": $reasoning},"
    done <<< "$model_ids"
    models_json="${models_json%,}]"

    # Update the provider config
    local provider_file="$CUSTOM_PROVIDERS_DIR/custom_freellmapi.json"
    if [[ -f "$provider_file" ]]; then
        # Use jq to update the models array
        jq --argjson models "$models_json" '.models = $models' "$provider_file" > "${provider_file}.tmp"
        mv "${provider_file}.tmp" "$provider_file"
        log_success "Updated FreeLLMAPI provider with $(echo "$models_json" | jq 'length') models"
    else
        log_error "Provider file not found: $provider_file"
        return 1
    fi
}

main() {
    echo "=============================================================================="
    echo "  Setting up Unsloth & FreeLLMAPI providers for goose"
    echo "=============================================================================="
    echo

    # Allow overriding via environment
    if [[ -n "${UNSLOTH_API_BASE_OVERRIDE:-}" ]]; then
        UNSLOTH_API_BASE="$UNSLOTH_API_BASE_OVERRIDE"
    fi
    if [[ -n "${FREELLM_API_BASE_OVERRIDE:-}" ]]; then
        FREELLM_API_BASE="$FREELLM_API_BASE_OVERRIDE"
    fi

    log_info "Unsloth API: $UNSLOTH_API_BASE"
    log_info "FreeLLMAPI API: $FREELLM_API_BASE"
    log_info "Config dir: $GOOSE_CONFIG_DIR"
    echo

    create_unsloth_provider
    create_freellmapi_provider

    echo
    log_info "Attempting to sync FreeLLMAPI models..."
    if sync_freellmapi_models; then
        log_success "Model sync completed"
    else
        log_warn "Model sync skipped (FreeLLMAPI not reachable)"
        log_info "Run '$0 sync' later when FreeLLMAPI is running"
    fi

    echo
    echo "=============================================================================="
    log_success "Provider setup complete!"
    echo "=============================================================================="
    echo
    echo "Next steps:"
    echo "  1. Set API keys (optional, both accept any non-empty key):"
    echo "     export UNSLOTH_API_KEY=\"unsloth\""
    echo "     export FREELLM_API_KEY=\"freellmapi\""
    echo "  2. Or run 'goose configure' to add them interactively"
    echo "  3. Restart goose to load the new providers"
    echo "  4. Sync models anytime: $0 sync"
    echo
}

case "${1:-setup}" in
    setup)
        main
        ;;
    sync)
        sync_freellmapi_models
        ;;
    unsloth)
        create_unsloth_provider
        ;;
    freellmapi)
        create_freellmapi_provider
        ;;
    *)
        echo "Usage: $0 [setup|sync|unsloth|freellmapi]"
        echo "  setup      - Create both providers and sync models (default)"
        echo "  sync       - Sync models from FreeLLMAPI only"
        echo "  unsloth    - Create only Unsloth provider"
        echo "  freellmapi - Create only FreeLLMAPI provider"
        exit 1
        ;;
esac