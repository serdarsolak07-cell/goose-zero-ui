> **goose-zero-ui**, açık kaynak [aaif-goose/goose](https://github.com/aaif-goose/goose) projesinin bir çatalıdır (fork). Üzerine bir Web UI, eklentiler ve yerel kurulum betikleri (Unsloth ve FreeLLMAPI sağlayıcıları, model senkronizasyonu) eklenmiştir. Apache-2.0 lisansı korunmuştur; bkz. [LICENSE](LICENSE). Orijinal goose README dosyası: [README_UPSTREAM.md](README_UPSTREAM.md).

# goose Local Setup with Unsloth & FreeLLMAPI

This guide covers setting up goose with local model providers:
- **Unsloth** - Local model running/training via OpenAI-compatible API
- **FreeLLMAPI** - Aggregates 87+ free LLM providers behind one endpoint

## Quick Start

### 1. Auto-Install Everything

```bash
cd /media/s/PROJELER/goose-main
chmod +x install.sh
./install.sh
```

This will:
- Install system dependencies (Rust, Node.js, pnpm, just)
- Build goose CLI and Desktop app
- Create `run.sh` helper script
- Set up Unsloth & FreeLLMAPI provider configs
- Install systemd timer for automatic model sync

### 2. Run goose

```bash
# CLI mode
./run.sh cli

# Desktop GUI
./run.sh gui

# Web UI (browser interface with a settings panel)
./run.sh web

# ACP server (for external clients like OpenClaw, Continue, etc.)
./run.sh acp
```

`./run.sh web` starts the web interface in `web-ui/` and prints its URL. It starts its own
`goose serve` ACP server and picks free ports automatically (web UI from 7331, ACP from 3284),
so it never collides with an already running server. See `web-ui/README.md` for details.

### 3. Configure Providers

After installation, the providers are created but need API keys:

```bash
# Option 1: Environment variables
export UNSLOTH_API_KEY="unsloth"
export FREELLM_API_KEY="freellmapi"

# Option 2: Interactive config
goose configure
```

### 4. Sync FreeLLMAPI Models

```bash
# Manual sync
./scripts/setup-providers.sh sync

# Or enable automatic hourly sync
systemctl --user enable --now goose-model-sync.timer
```

## Provider Details

### Unsloth (Local)
- **Default API**: `http://localhost:8888/v1`
- **Setup**: Install [Unsloth Desktop](https://unsloth.ai/download) → Settings → API → Enable
- **Models**: Pre-configured with popular Unsloth models (Qwen3.8, GLM-5.3, Kimi K3, DeepSeek-V4, Gemma-4)
- **API Key**: Any non-empty string works (e.g., "unsloth")

### FreeLLMAPI (Local)
- **Default API**: `http://localhost:8080/v1`
- **Setup**: 
  ```bash
  cd /media/s/PROJELER/freellmapi
  docker-compose up -d
  # Or: cd server && npm install && npm start
  ```
- **Dashboard**: `http://localhost:8080` - Add API keys for 87+ providers
- **Models**: Fetched dynamically from `/v1/models` endpoint
- **API Key**: Any non-empty string works (e.g., "freellmapi")

## Adding Custom Models ("Blue Models")

Use the helper script to add your own fine-tuned or custom models:

```bash
# Add to Unsloth
./scripts/add-custom-model.sh unsloth my-fine-tuned-model "My Fine-tuned Model"

# Add to FreeLLMAPI (with vision support)
./scripts/add-custom-model.sh freellmapi custom/llama-3.1-8b --vision --context 128000

# Add with reasoning support
./scripts/add-custom-model.sh unsloth my-reasoning-model --reasoning

# List models in a provider
./scripts/add-custom-model.sh unsloth --list
```

## Scripts Overview

| Script | Purpose |
|--------|---------|
| `install.sh` | Full auto-install (deps, build, providers, systemd) |
| `run.sh` | Helper to run goose CLI/GUI/ACP |
| `scripts/setup-providers.sh` | Create/update provider configs & sync models |
| `scripts/add-custom-model.sh` | Add custom models to any provider |
| `scripts/fetch-freellmapi-models.sh` | Fetch models from FreeLLMAPI API |
| `scripts/install-systemd.sh` | Install systemd user services |

## Systemd Services

Auto-installed to `~/.config/systemd/user/`:

- **goose-model-sync.service** - One-shot model sync
- **goose-model-sync.timer** - Runs hourly (5min after boot)

```bash
# Enable auto-sync
systemctl --user enable --now goose-model-sync.timer

# Manual sync
systemctl --user start goose-model-sync.service

# Check status
systemctl --user status goose-model-sync.timer

# View logs
journalctl --user -u goose-model-sync.service -f
```

## Configuration Files

### Provider Configs
Created in `~/.config/goose/custom_providers/`:
- `custom_unsloth.json` - Unsloth provider config
- `custom_freellmapi.json` - FreeLLMAPI provider config

### Example goose Config
See `unsloth-config.example.toml` for reference.

## Troubleshooting

### Provider not showing in goose
1. Restart goose after adding providers
2. Check `goose configure` → Providers
3. Verify config files in `~/.config/goose/custom_providers/`

### FreeLLMAPI model sync fails
1. Ensure FreeLLMAPI is running: `curl http://localhost:8080/v1/models`
2. Check FreeLLMAPI dashboard has API keys configured
3. Run sync manually: `./scripts/setup-providers.sh sync`

### Build failures
```bash
# Clean rebuild
cargo clean
./run.sh build cli

# For desktop
cd ui/desktop && rm -rf node_modules out && pnpm install && pnpm run make
```

## Integration with Other Tools

### OpenClaw / ACP Clients
```bash
# Start ACP server
./run.sh acp

# Connect from OpenClaw, Continue, etc. to localhost:45731 (default ACP port)
```

### Unsloth Start (for Claude Code, Codex, etc.)
```bash
# Unsloth can also proxy to goose
unsloth start openclaw --model unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_XL
```

## Directory Structure

```
/media/s/PROJELER/goose-main/
├── install.sh                    # Main auto-installer
├── run.sh                        # Run helper
├── unsloth-config.example.toml   # Config template
├── scripts/
│   ├── setup-providers.sh        # Provider setup & sync
│   ├── add-custom-model.sh       # Add custom models
│   ├── fetch-freellmapi-models.sh # Model fetcher
│   ├── install-systemd.sh        # Systemd installer
│   ├── goose-model-sync.service  # Systemd service
│   └── goose-model-sync.timer    # Systemd timer
└── ... (goose source)
```

## Next Steps (Your Roadmap)

1. ✅ Auto-install script (`install.sh`)
2. ✅ Run helper (`run.sh`)
3. ✅ Unsloth API integration (OpenAI-compatible provider)
4. ✅ FreeLLMAPI integration (dynamic model fetching)
5. ✅ Custom model addition script
6. 🔲 Add your "blue models" via `add-custom-model.sh`
7. 🔲 Provide API endpoint for external model access
8. 🔲 Connect OpenClaw to goose via ACP

## Useful Links

- [goose Documentation](https://goose-docs.ai)
- [Unsloth API Docs](https://unsloth.ai/docs/basics/api)
- [FreeLLMAPI Docs](https://freellmapi.co/docs)
- [Agent Client Protocol (ACP)](https://agentclientprotocol.com/)