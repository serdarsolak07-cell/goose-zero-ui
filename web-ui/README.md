# goose web UI

A browser front-end for [goose](https://github.com/block/goose) that drives `goose serve` over ACP
and adds a full settings panel, extension/MCP management, agent and memory tooling, and a
bilingual (Turkish / English) interface.

The design language is adapted from the **Linear** system (dark `#010102` canvas, lavender
`#5e6ad2` accent, restrained hairline borders).

- Turkish documentation: [README.tr.md](README.tr.md)

```
browser  ──HTTP/WS──▶  web-ui/server.js  ──ACP (JSON-RPC over WebSocket)──▶  goose serve  ──▶  goose runtime
```

---

## 1. What it is

| Layer | File | Responsibility |
|---|---|---|
| UI | `web-ui/public/index.html`, `styles.css`, `app.js`, `i18n.js` | Chat transcript, composer, settings panel, pickers, TR/EN translations |
| Server | `web-ui/server.js` | Express REST API, WebSocket fan-out to the browser, ACP client, spawns and supervises `goose serve` |
| Launchers | `start.sh` / `stop.sh`, `start.ps1` / `stop.ps1` | Background start, health wait, browser open, clean stop |
| Installers | `install.sh`, `install.ps1` | Prerequisite checks, dependency install, goose build, shortcuts, systemd unit |
| goose | `target/release/goose` or `goose` on `PATH` | The actual agent runtime (`goose 1.63.0` here) |

`server.js` starts `goose serve --host 127.0.0.1 --port <free>` itself, connects to
`ws://127.0.0.1:<acpPort>/acp` with the `X-Secret-Key` header (401 without it), and multiplexes ACP
updates to every connected browser over `/ws`.

**Ports are picked automatically.** The web UI scans upward from `7331`, the ACP server from
`3284`, and skips anything already occupied — so two copies can run side by side without a
configuration change.

---

## 2. Requirements

| Requirement | Notes |
|---|---|
| Node.js ≥ 20 | `node -v`; the installers can install it (`--install-deps` / `-InstallDeps`) |
| npm | ships with Node |
| goose binary | `target/release/goose` (Windows: `goose.exe`), then `target/debug`, then `PATH`. The installers build it with `cargo build --release -p goose-cli --bin goose` when missing |
| Rust toolchain | only needed to build goose from source |
| Linux / macOS / Windows | Linux and macOS use bash scripts, Windows uses PowerShell + `.cmd` wrappers |

Optional services are discovered at runtime, not required: FreeLLMAPI (`127.0.0.1:3001`),
Unsloth Studio (`localhost:8888`), Ollama (`11434`), LM Studio (`1234`), llama.cpp (`8081`).

---

## 3. Install

### Linux / macOS

```bash
cd web-ui
./install.sh                 # dependencies, goose binary, shortcuts
./install.sh --install-deps   # also try to install Node.js / Rust (apt, dnf, pacman, zypper, apk, brew)
./install.sh --service        # systemd --user unit, starts at login (and before login with linger)
./install.sh --check          # read-only environment report
./install.sh --start          # install, then launch
./install.sh --uninstall      # remove shortcuts and the service unit (data/ is kept)
```

The installer writes a desktop entry (`~/.local/share/applications/goose-web-ui.desktop`), copies it
to the desktop folder, installs an icon, and links `~/.local/bin/goose-web-ui` to `start.sh`. All
paths are derived from where the `web-ui` folder actually lives — nothing is hard-coded.

### Windows

```bat
cd web-ui
install.cmd                  REM dependencies, goose binary, Desktop + Start Menu shortcuts
install.cmd -InstallDeps     REM install Node.js LTS / Rust via winget when missing
install.cmd -Check
install.cmd -Start
install.cmd -Uninstall
```

`start.cmd` and `stop.cmd` are double-clickable. `start.ps1` launches Node in a hidden window and
writes `data\webui.log` plus `data\webui.err.log`.

### systemd --user (Linux)

`./install.sh --service` writes `~/.config/systemd/user/goose-web-ui.service`:

```ini
[Service]
Type=simple
WorkingDirectory=<web-ui>
ExecStart=<absolute node> server.js
Restart=on-failure
RestartSec=3
```

It runs `enable --now`, tries `loginctl enable-linger` so the UI also starts before you log in, and
then `start.sh` / `stop.sh` transparently delegate to `systemctl --user start|stop` so a second
unsupervised instance never appears.

```bash
systemctl --user status goose-web-ui
journalctl --user -u goose-web-ui -f
```

---

## 4. Run

```bash
./web-ui/start.sh            # background start, picks a free port, opens the browser
NO_OPEN=1 ./web-ui/start.sh  # same, without opening a browser
PORT=7400 ./web-ui/start.sh  # prefer a specific web port (falls back to the next free one)
./web-ui/stop.sh             # stop (pid file, then port owner, then the systemd unit)

cd goose-main && ./run.sh web   # equivalent entry point from the repo root

cd web-ui && npm install && npm start   # foreground, logs to the terminal
```

`start.sh` is idempotent: if an instance from this folder is already running it only prints the URL
and opens the browser. If the port is held by a *different* copy, it starts anyway and takes the next
free port. The instance check uses a `dir` fingerprint in `/api/health`, so two checkouts never
confuse each other.

Runtime files:

| Path | Purpose |
|---|---|
| `web-ui/data/settings.json` | secret key, ACP port, working directory, approval mode, UI language, extra models (mode `600`) |
| `web-ui/data/webui.pid` | pid of the running server |
| `web-ui/data/webui.log` | launcher log, also contains the announced URL |

Health check: `curl -sf http://127.0.0.1:7331/api/health` →
`{"ok":true,"acp":true,"goosePort":3284,"dir":"/path/to/web-ui"}`.

---

## 5. Interface language (TR / EN)

The whole interface is bilingual. Two ways to switch:

- **Top bar chip** — the `TR` / `EN` button next to the model chip toggles the language instantly,
  without a reload.
- **Settings → General → Interface language** — a dropdown with `Türkçe` / `English`.

The choice is stored in `localStorage` (per browser, applies immediately) and mirrored to
`data/settings.json` as `uiLang`, so a fresh browser on the same machine follows the server value.

Implementation: `public/i18n.js` holds the Turkish→English dictionary (300+ entries), pattern rules
for composed strings, a `MutationObserver` that translates dynamically rendered content, and the
`GooseI18n.setLang/toggle/getLang` API. Original text is remembered per node so switching back to
Turkish restores the source exactly. Content produced by goose itself (extension descriptions, agent
files, skills, model names) is intentionally left in its own language; the server also localises the
self-check suffix it appends to prompts.

---

## 6. Settings panel

Nine tabs, all backed by the REST API below.

| Tab | What it controls |
|---|---|
| **General** | Interface language, default provider and model (with provider dropdown and free-text model id), API keys written to the goose secret store, custom provider creation (OpenAI/Anthropic-compatible endpoint + key + model list), working directory for new chats |
| **Model & context** | Default approval mode, thinking effort (off → low → medium → high → max, i.e. test-time compute), self-check toggle, auto-compaction toggle, compaction threshold as a percentage of context, explanatory cards |
| **Extensions & MCP** | Installs / removes platform extensions and MCP servers, toggles `enabled`, adds `stdio` or HTTP MCP servers, and an 8-server catalogue (Filesystem, Memory, Git, Fetch, SQLite, Sequential Thinking, Time, GitHub) installable in one click |
| **Agents** | Lists `.goose/agents/*.md` (+ `.claude/agents`, `.agents/agents`) and creates new agent files with YAML front matter (`name`, `description`) plus an instruction body |
| **Memory** | Edits `MEMORY.md`, "Consolidate this chat into memory" runs a separate goose session that merges durable decisions/commands/pitfalls (≤ 80 lines), Chat Recall toggle |
| **Tool permissions** | Every tool the runtime exposes, with always-allow / ask / never lists mirrored to `~/.config/goose/permission.yaml` |
| **Commands & prompts** | System prompt templates (view, edit, reset to default) and the slash command reference |
| **Connection** | Web UI URL, ACP port, goose version, goose binary path, working directory, restart-the-goose-server button |
| **About** | Architecture note, versions, keyboard shortcuts (Ctrl/Cmd+K new chat, Enter send, Shift+Enter newline, `/` commands, Esc close settings) |

### Chat surface

Streaming answers, collapsible thinking blocks, tool call cards with input/output/diff, plan lists, a
token counter, `+` file/folder attach picker (navigable, multi-select, folder attach), slash command
popup, `@agent` popup, per-session menu (rename, compact, export Markdown/JSON, delete), permission
cards collapsed to one line once answered, and a model chip that opens a searchable
provider/model picker with context sizes.

---

## 7. Four capability areas

**1) Test-time compute / reasoning.** Effort chip in the top bar or the Model tab; stored as the
`gooseThinkingEffort` preference and applied as `thinking_effort` where the model supports it. The
self-check switch appends *verify your solution before answering* to each message. Reasoning streams
into "thinking" blocks.

**2) Model Context Protocol (MCP).** Extensions tab plus catalogue; tools land in the permissions
list on the next turn.

**3) Multi-agent.** `@name` mentions resolve to agent files; with the Summon extension agents take
over tasks in an independent context, which makes parallel decomposition practical.

**4) Memory consolidation.** `MEMORY.md` is consolidated deliberately (never appended blindly),
registered in `CONTEXT_FILE_NAMES` so new sessions load it as a context file, and kept independent
of context compaction.

---

## 8. HTTP API

| Method & path | Purpose |
|---|---|
| `GET /api/health` | `ok`, `acp`, `goosePort`, `dir` fingerprint |
| `GET /api/state` | versions, ports, cwd, mode, self-check, `uiLang`, defaults, config |
| `GET /api/sessions`, `POST /api/sessions` | list / create sessions |
| `POST /api/sessions/:id/load` | replay a session |
| `POST /api/sessions/:id/message` | send a prompt (events arrive over `/ws`) |
| `POST /api/sessions/:id/cancel` | stop the current turn |
| `POST /api/sessions/:id/compact` | summarise context now |
| `POST /api/sessions/:id/config` | set a session config option (mode, model…) |
| `POST /api/sessions/:id/rename`, `DELETE /api/sessions/:id` | rename / delete |
| `GET /api/sessions/:id/export` | Markdown or JSON export |
| `POST /api/permission` | answer a permission request |
| `ALL /api/settings` | working directory, approval mode, self-check, `uiLang` |
| `/api/models`, `/api/models/discover`, `/api/models/local` | model lists, provider discovery, local scans |
| `/api/secrets`, `/api/providers`, `/api/providers/custom` | secrets and providers |
| `/api/extensions`, `/api/extensions/enabled`, `/api/mcp/catalog` | extensions and MCP |
| `/api/tools`, `/api/prompts`, `/api/commands`, `/api/agents` | tool, prompt, command, agent data |
| `/api/memory`, `/api/memory/consolidate`, `/api/memory/status` | memory file and consolidation |
| `/api/fs` | file/folder browser for the attach picker |
| `/api/preferences` | goose preference store |
| `/api/goose/restart` | restart the supervised `goose serve` |
| `WS /ws` | `hello`, `update`, `turn_start`, `turn_end`, `turn_error`, `permission`, `config`, `defaults` |

---

## 9. Where state lives

| Path | Content |
|---|---|
| `web-ui/data/settings.json` | web UI preferences incl. `uiLang`, ACP secret key (mode `600`) |
| `~/.config/goose/config.yaml` | goose config (`GOOSE_AUTO_COMPACT_THRESHOLD`, `GOOSE_THINKING_EFFORT`, `CONTEXT_FILE_NAMES`) |
| `~/.config/goose/secrets.yaml` | provider API keys (`FREELLM_API_KEY`, `CUSTOM_*_API_KEY`) |
| `~/.config/goose/custom_providers/*.json` | custom providers (base URL, auth, model list) |
| `~/.config/goose/permission.yaml` | always-allow / ask / never tool lists |
| `~/.local/share/goose/sessions/sessions.db` | goose session store (shared with the CLI) |
| `MEMORY.md` | project memory, consolidated on demand |

Keep `data/settings.json`'s `secretKey` in sync with `GOOSE_SERVER__SECRET_KEY`; connections without
a matching key get 401 on `/acp`.

---

## 10. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `HATA: Node.js 20+ gerekli` | upgrade Node (`install.sh --install-deps`, `install.ps1 -InstallDeps`, nvm, or nodejs.org) |
| `goose ikilisi yok ve cargo bulunamadı` | build goose: `cargo build --release -p goose-cli --bin goose`, or install Rust |
| UI opens but says *no goose connection* | `goose serve` failed to start; check `web-ui/data/webui.log`, then Connection → restart |
| 401 on `/acp` | `secretKey` mismatch — restart the UI so it re-exports `GOOSE_SERVER__SECRET_KEY` |
| Port already in use | expected: the UI walks to the next free port; read the URL from the log |
| `start.sh` says already running | another instance from the same folder; use `stop.sh` or the URL it prints |
| Model list empty | add a provider/API key in Settings → General, or point at a local server (FreeLLMAPI 3001, Ollama 11434) |
| UI language will not persist | `localStorage` blocked; Settings → General → Interface language still works per session |
| Debug ACP frames | `GOOSE_WEB_DEBUG=1` in the server environment |

The server binds `127.0.0.1` only and never exposes itself to the network.

---

## 11. Development

```bash
cd web-ui
node --check server.js && node --check public/app.js && node --check public/i18n.js
node server.js                 # foreground, Ctrl+C stops goose serve too
bash -n start.sh stop.sh install.sh
pwsh -NoProfile -Command "Get-Content start.ps1 -Raw | New-Object System.Management.Automation.ScriptBlock | Out-Null"   # syntax check on Linux
```

Front-end files are plain ES2020 — no bundler, no build step. Add a Turkish string to the UI and the
English translation goes into the `EN` map in `public/i18n.js`.

---

## 12. How it works: memory, context and capabilities

### Automatic context compaction

| Setting | Value |
|---|---|
| Trigger | When used tokens exceed **80%** of the model's context window (`DEFAULT_COMPACTION_THRESHOLD = 0.8`) |
| Hard cap | **225,000 tokens** (`DEFAULT_AUTO_COMPACT_TOKEN_LIMIT`); threshold = min(80%, 225,000 / window). E.g. 22.5% on a 1M window |
| Parameters | `GOOSE_AUTO_COMPACT_THRESHOLD`, `GOOSE_AUTO_COMPACT_TOKEN_LIMIT` (threshold ≤ 0 or ≥ 1 → auto-compaction off) |
| Web UI | Settings → slider **50–95%**, steps of 5; context meter bottom right |
| Manual | “compact context” button or `/compact` |

Once the threshold is crossed, goose summarizes the conversation and continues in the same turn. Code: `crates/goose/src/context_mgmt/mod.rs`.

### MEMORY.md (persistent memory)

- **Not automatic.** It is written only by the “consolidate memory” button in Settings → **Memory** (`POST /api/memory/consolidate`).
- The open session's transcript (up to 60,000 characters) is handed to the model in a temporary session.
- Rules: reusable facts only; duplicates removed, contradictions updated; **max 80 lines**; headings `## Proje`, `## Komutlar`, `## Kararlar`, `## Tuzaklar`, `## Tercihler`; no other file is touched.
- The file is written to the working directory and added to `CONTEXT_FILE_NAMES`, so later sessions read it automatically. It can also be edited by hand in the Memory tab.

### Capabilities

- Read, write and edit files; browse directories
- Terminal commands (bash / PowerShell) with live output
- Read PDFs, read/write Word and Excel
- Charts and diagrams (bar, line, map, radar, sankey, treemap, donut, chord)
- Computer control (app/keyboard automation)
- 8 built-in MCP plugins: Filesystem, Memory, Git, Fetch (web page fetching), SQLite, Sequential Thinking, Time, GitHub
- Cron-scheduled workflows (recipes; `goose schedule`)
- Sub-agent delegation (Summon), todo list, past-chat search

> **Note:** There is **no built-in web search** tool. Enable the Fetch MCP plugin to fetch web pages; search needs a separate search MCP server.
