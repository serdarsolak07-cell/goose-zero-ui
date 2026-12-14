'use strict';

const express = require('express');
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { spawn } = require('child_process');
const { WebSocketServer, WebSocket } = require('ws');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const GOOSE_LOG = path.join(DATA_DIR, 'goose-serve.log');
const PUBLIC_DIR = path.join(ROOT, 'public');

const IS_WINDOWS = process.platform === 'win32';

function resolveGooseBin() {
  if (process.env.GOOSE_BIN) return process.env.GOOSE_BIN;
  const exe = IS_WINDOWS ? 'goose.exe' : 'goose';
  const candidates = [
    path.resolve(ROOT, '..', 'target', 'release', exe),
    path.resolve(ROOT, '..', 'target', 'debug', exe),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  const pathDirs = (process.env.PATH || '').split(path.delimiter);
  for (const dir of pathDirs) {
    const candidate = path.join(dir, exe);
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* ignore */
    }
  }
  return candidates[0];
}

const GOOSE_BIN = resolveGooseBin();
const HOME_DIR = os.homedir();
const PROMPT_TIMEOUT_MS = 30 * 60 * 1000;
const PERMISSION_TIMEOUT_MS = 10 * 60 * 1000;

fs.mkdirSync(DATA_DIR, { recursive: true });

function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeSettings(next) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2), { mode: 0o600 });
  try {
    fs.chmodSync(SETTINGS_FILE, 0o600);
  } catch {
    /* ignore */
  }
  return next;
}

const settings = Object.assign(
  {
    secretKey: crypto.randomBytes(24).toString('hex'),
    acpPort: null,
    cwd: path.resolve(ROOT, '..'),
    mode: 'auto',
    selfCheck: false,
    uiLang: 'tr',
    extraModels: {},
    providerId: null,
    modelId: null,
  },
  readSettings()
);
writeSettings(settings);

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '127.0.0.1');
  });
}

async function findFreePort(start, end) {
  for (let port = start; port <= end; port += 1) {
    if (await isPortFree(port)) return port;
  }
  throw new Error(`No free port between ${start} and ${end}`);
}

/* ------------------------------------------------------------------ */
/* goose serve process                                                */
/* ------------------------------------------------------------------ */

const goose = {
  child: null,
  port: null,
  version: null,
  healthy: false,
  starting: null,
};

function gooseUrl(port) {
  return `http://127.0.0.1:${port}`;
}

async function healthOk(port) {
  try {
    const res = await fetch(`${gooseUrl(port)}/health`, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

function logStream(file) {
  return fs.createWriteStream(file, { flags: 'a' });
}

async function ensureGoose() {
  if (goose.healthy && goose.port && (await healthOk(goose.port))) return goose.port;
  if (goose.starting) return goose.starting;

  goose.starting = (async () => {
    let port = null;
    if (settings.acpPort && (await isPortFree(settings.acpPort))) {
      port = settings.acpPort;
    } else {
      port = await findFreePort(3284, 3400);
      settings.acpPort = port;
      writeSettings(settings);
    }

    if (!(await healthOk(port))) {
      if (!fs.existsSync(GOOSE_BIN)) {
        throw new Error(
          `goose binary not found at ${GOOSE_BIN}. Build it with: cargo build --release -p goose-cli --bin goose ` +
            `(or set GOOSE_BIN to an existing goose executable)`
        );
      }
      const out = logStream(GOOSE_LOG);
      const child = spawn(
        GOOSE_BIN,
        ['serve', '--host', '127.0.0.1', '--port', String(port), '--dangerously-unauthenticated'],
        {
          cwd: path.resolve(ROOT, '..'),
          env: { ...process.env, GOOSE_SERVER__SECRET_KEY: settings.secretKey },
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );
      child.stdout.pipe(out);
      child.stderr.pipe(out);
      child.on('exit', (code, signal) => {
        log(`goose serve exited (code=${code} signal=${signal})`);
        goose.child = null;
        goose.healthy = false;
      });
      goose.child = child;
    }

    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (await healthOk(port)) {
        goose.port = port;
        goose.healthy = true;
        log(`goose serve ready on ${gooseUrl(port)}`);
        return port;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    goose.healthy = false;
    throw new Error(`goose serve did not become healthy on port ${port}`);
  })();

  try {
    return await goose.starting;
  } finally {
    goose.starting = null;
  }
}

async function restartGoose() {
  if (goose.child) {
    try {
      goose.child.kill('SIGTERM');
    } catch {
      /* ignore */
    }
  }
  goose.child = null;
  goose.healthy = false;
  if (acp.isOpen()) acp.close();
  if (settings.acpPort) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && !(await isPortFree(settings.acpPort))) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  await ensureGoose();
  await acp.connect();
  return goose.port;
}

/* ------------------------------------------------------------------ */
/* ACP client (JSON-RPC over WebSocket to goose serve)                */
/* ------------------------------------------------------------------ */

const EventEmitter = require('events');

class AcpClient extends EventEmitter {
  constructor() {
    super();
    this.ws = null;
    this.pending = new Map();
    this.nextId = 1;
    this.connected = false;
    this.agentInfo = null;
    this.connectPromise = null;
  }

  isOpen() {
    return this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  async connect() {
    if (this.isOpen()) return;
    if (this.connectPromise) return this.connectPromise;
    this.connectPromise = (async () => {
      const port = await ensureGoose();
      const url = `ws://127.0.0.1:${port}/acp`;
      await new Promise((resolve, reject) => {
        const ws = new WebSocket(url, {
          headers: { 'X-Secret-Key': settings.secretKey, Origin: 'http://localhost' },
        });
        const timer = setTimeout(() => {
          ws.terminate();
          reject(new Error('timeout connecting to goose ACP'));
        }, 10000);
        ws.once('open', () => {
          clearTimeout(timer);
          this.ws = ws;
          resolve();
        });
        ws.once('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      this.ws.on('message', (data) => this.handleMessage(data));
      this.ws.on('close', () => {
        this.connected = false;
        this.emit('disconnected');
        for (const { reject } of this.pending.values()) reject(new Error('ACP connection closed'));
        this.pending.clear();
      });
      this.ws.on('error', (err) => log('ACP socket error:', err.message));

      const init = await this.request('initialize', {
        protocolVersion: 1,
        clientCapabilities: {
          session: { compaction: {}, notices: {} },
        },
        clientInfo: { name: 'goose-web-ui', version: '1.0.0' },
      }, 20000);
      this.agentInfo = init.agentInfo || null;
      goose.version = this.agentInfo ? this.agentInfo.version : null;
      this.connected = true;
      this.emit('connected', this.agentInfo);
    })();

    try {
      await this.connectPromise;
    } finally {
      this.connectPromise = null;
    }
  }

  handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.id !== undefined && msg.method === undefined) {
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) {
        const err = new Error(msg.error.message || 'ACP error');
        err.data = msg.error.data;
        err.code = msg.error.code;
        entry.reject(err);
      } else {
        entry.resolve(msg.result);
      }
      return;
    }

    if (process.env.GOOSE_WEB_DEBUG) {
      const detail =
        msg.method === 'session/update' && msg.params?.update?.sessionUpdate === 'current_mode_update'
          ? ` (mode=${msg.params.update.currentModeId})`
          : msg.method === 'session/update'
            ? ''
            : msg.method || (msg.id !== undefined ? `response ${msg.id}` : 'unknown');
      if (detail) log('ACP <-', detail);
    }

    if (msg.method === 'session/update' && msg.params) {
      this.emit('update', msg.params);
      return;
    }

    if (msg.id !== undefined && msg.method) {
      this.handleAgentRequest(msg);
      return;
    }

    if (msg.method) {
      this.emit('notification', msg);
    }
  }

  handleAgentRequest(msg) {
    const respond = (result) => {
      if (this.isOpen()) this.ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
    };
    const respondError = (message) => {
      if (this.isOpen()) {
        this.ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message } }));
      }
    };

    if (msg.method === 'session/request_permission') {
      this.emit('permission', { requestId: msg.id, params: msg.params, respond });
      return;
    }
    if (msg.method && msg.method.startsWith('fs/')) {
      respondError('filesystem access is not provided by this client');
      return;
    }
    if (msg.method && msg.method.startsWith('terminal/')) {
      respondError('terminal access is not provided by this client');
      return;
    }
    if (msg.method === 'elicitation/create') {
      respondError('elicitation is not supported');
      return;
    }
    respondError(`unsupported client method: ${msg.method}`);
  }

  request(method, params, timeout = 60000) {
    return new Promise((resolve, reject) => {
      if (!this.isOpen()) {
        reject(new Error('ACP connection is not open'));
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    });
  }

  notify(method, params) {
    if (this.isOpen()) this.ws.send(JSON.stringify({ jsonrpc: '2.0', method, params }));
  }

  close() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.connected = false;
  }
}

const acp = new AcpClient();

/* ------------------------------------------------------------------ */
/* HTTP + WebSocket server                                            */
/* ------------------------------------------------------------------ */

const app = express();
app.use(express.json({ limit: '4mb' }));
app.use(express.static(PUBLIC_DIR, { index: 'index.html' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const browsers = new Set();

function broadcast(message) {
  const payload = JSON.stringify(message);
  for (const client of browsers) {
    if (client.readyState === WebSocket.OPEN) client.send(payload);
  }
}

acp.on('update', (params) => broadcast({ type: 'update', params }));
acp.on('connected', () => broadcast({ type: 'acp', connected: true }));
acp.on('disconnected', () => broadcast({ type: 'acp', connected: false }));
acp.on('permission', ({ requestId, params, respond }) => {
  pendingPermissions.set(String(requestId), { respond, params });
  broadcast({ type: 'permission', requestId, params });
  setTimeout(() => {
    if (pendingPermissions.has(String(requestId))) {
      pendingPermissions.delete(String(requestId));
      respond({ outcome: { outcome: 'cancelled' } });
      broadcast({ type: 'permission_timeout', requestId });
    }
  }, PERMISSION_TIMEOUT_MS);
});

const pendingPermissions = new Map();
const busySessions = new Set();

wss.on('connection', (ws, req) => {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host = req.headers.host || '';
      if (parsed.host !== host) {
        ws.close(1008, 'origin not allowed');
        return;
      }
    } catch {
      ws.close(1008, 'origin not allowed');
      return;
    }
  }
  browsers.add(ws);
  ws.on('close', () => browsers.delete(ws));
  ws.on('error', () => browsers.delete(ws));
  ws.send(JSON.stringify({
    type: 'hello',
    connected: acp.isOpen(),
    version: goose.version,
    busy: [...busySessions],
  }));
});

async function withAcp(fn) {
  if (!acp.isOpen()) await acp.connect();
  return fn();
}

app.get('/api/state', async (req, res) => {
  try {
    await withAcp(async () => {});
  } catch (err) {
    log('state: ACP connect failed:', err.message);
  }
  let defaults = { providerId: settings.providerId, modelId: settings.modelId };
  let config = null;
  if (acp.isOpen()) {
    try {
      defaults = await acp.request('_goose/unstable/defaults/read', {});
    } catch (err) {
      log('defaults read failed:', err.message);
    }
    try {
      config = (await acp.request('_goose/unstable/config/read-all', {})).config || null;
    } catch {
      config = null;
    }
  }
  if (defaults && defaults.providerId) {
    settings.providerId = defaults.providerId;
    settings.modelId = defaults.modelId || settings.modelId;
    writeSettings(settings);
  }
  res.json({
    app: {
      version: goose.version,
      webPort: actualPort,
      acpPort: goose.port,
      connected: acp.isOpen(),
      cwd: settings.cwd,
      mode: settings.mode,
      selfCheck: settings.selfCheck,
      uiLang: settings.uiLang || 'tr',
      gooseBin: GOOSE_BIN,
    },
    defaults,
    config,
  });
});

app.get('/api/providers', async (req, res) => {
  try {
    const out = await withAcp(() => acp.request('_goose/unstable/providers/list', {}, 60000));
    res.json({ entries: out.entries || [] });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

app.post('/api/providers/refresh', async (req, res) => {
  try {
    const providerIds = req.body && req.body.providerIds ? req.body.providerIds : [];
    await withAcp(() => acp.request('_goose/unstable/providers/inventory/refresh', { providerIds }, 120000));
    const out = await acp.request('_goose/unstable/providers/list', {}, 60000);
    res.json({ entries: out.entries || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/defaults', async (req, res) => {
  const { providerId, modelId } = req.body || {};
  if (!providerId) {
    res.status(400).json({ error: 'providerId is required' });
    return;
  }
  try {
    const out = await withAcp(() =>
      acp.request('_goose/unstable/defaults/save', { providerId, modelId: modelId || null }, 30000)
    );
    settings.providerId = out.providerId || providerId;
    settings.modelId = out.modelId || null;
    writeSettings(settings);
    broadcast({ type: 'defaults', defaults: out });
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.put('/api/settings', (req, res) => {
  const { cwd, mode, selfCheck, uiLang } = req.body || {};
  if (typeof cwd === 'string' && cwd.trim()) settings.cwd = path.resolve(cwd.trim());
  if (typeof mode === 'string' && mode.trim()) settings.mode = mode.trim();
  if (typeof selfCheck === 'boolean') settings.selfCheck = selfCheck;
  if (uiLang === 'tr' || uiLang === 'en') settings.uiLang = uiLang;
  writeSettings(settings);
  res.json({
    cwd: settings.cwd,
    mode: settings.mode,
    selfCheck: settings.selfCheck,
    uiLang: settings.uiLang || 'tr',
  });
});

app.put('/api/secrets', async (req, res) => {
  const { key, value } = req.body || {};
  if (!key) {
    res.status(400).json({ error: 'key is required' });
    return;
  }
  try {
    await withAcp(() =>
      acp.request('_goose/unstable/config/upsert', { key, value: value || '', isSecret: true }, 30000)
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.get('/api/sessions', async (req, res) => {
  const cwd = typeof req.query.cwd === 'string' && req.query.cwd ? req.query.cwd : undefined;
  try {
    const out = await withAcp(() => acp.request('session/list', { cwd }, 30000));
    res.json({ sessions: out.sessions || [] });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

app.post('/api/sessions', async (req, res) => {
  const cwd = (req.body && req.body.cwd) || settings.cwd;
  try {
    const out = await withAcp(() => acp.request('session/new', { cwd, mcpServers: [] }, 60000));
    const sessionId = out.sessionId;
    const mode = (req.body && req.body.mode) || settings.mode;
    let modes = out.modes || null;
    let configOptions = out.configOptions || null;
    if (mode && modes && modes.availableModes && modes.currentModeId !== mode) {
      try {
        const r = await acp.request('session/set_config_option', { sessionId, configId: 'mode', value: mode }, 30000);
        if (r && r.configOptions) configOptions = r.configOptions;
        modes = { ...modes, currentModeId: mode };
      } catch (err) {
        log('failed to set session mode:', err.message);
      }
    }
    res.json({ sessionId, cwd, modes, configOptions });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.post('/api/sessions/:sessionId/load', async (req, res) => {
  const { sessionId } = req.params;
  const cwd = (req.body && req.body.cwd) || settings.cwd;
  try {
    const out = await withAcp(() => acp.request('session/load', { sessionId, cwd, mcpServers: [] }, 60000));
    res.json({ sessionId, cwd, modes: out.modes || null, configOptions: out.configOptions || null });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

function attachmentBlocks(attachments) {
  if (!Array.isArray(attachments) || !attachments.length) return [];
  const blocks = [];
  const notes = [];
  for (const raw of attachments.slice(0, 50)) {
    const item = typeof raw === 'string' ? { path: raw, type: 'file' } : raw || {};
    const abs = path.resolve(String(item.path || ''));
    if (!abs) continue;
    if (item.type === 'dir') {
      notes.push(`- ${abs} (klasör)`);
      continue;
    }
    let stat = null;
    try {
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      notes.push(`- ${abs} (klasör)`);
      continue;
    }
    notes.push(`- ${abs} (dosya)`);
    let mimeType = 'text/plain';
    if (/\.(png|jpe?g|gif|webp)$/i.test(abs)) mimeType = 'image/' + abs.split('.').pop().toLowerCase();
    else if (/\.pdf$/i.test(abs)) mimeType = 'application/pdf';
    else if (/\.(json|md|ya?ml|toml|rs|ts|js|py|sh|css|html)$/i.test(abs)) mimeType = 'text/plain';
    else mimeType = 'application/octet-stream';
    blocks.push({
      type: 'resource_link',
      uri: `file://${abs}`,
      name: path.basename(abs),
      mimeType,
      size: stat.size,
    });
    if (stat.size <= 200 * 1024 && mimeType === 'text/plain') {
      try {
        const content = fs.readFileSync(abs, 'utf8');
        if (!content.includes('\u0000')) {
          blocks.push({ type: 'text', text: `--- ${abs} ---\n${content}` });
        }
      } catch {
        /* ignore unreadable */
      }
    }
  }
  if (notes.length) {
    blocks.unshift({ type: 'text', text: `Bağlam olarak eklenen dosyalar/klasörler:\n${notes.join('\n')}` });
  }
  return blocks;
}

app.post('/api/sessions/:sessionId/message', async (req, res) => {
  const { sessionId } = req.params;
  const text = (req.body && req.body.text ? String(req.body.text) : '').trim();
  const attachments = (req.body && req.body.attachments) || [];
  if (!text && !Array.isArray(attachments)) {
    res.status(400).json({ error: 'text is required' });
    return;
  }
  if (busySessions.has(sessionId)) {
    res.status(409).json({ error: 'session is already running a turn' });
    return;
  }
  try {
    await withAcp(async () => {});
  } catch (err) {
    res.status(503).json({ error: err.message });
    return;
  }
  busySessions.add(sessionId);
  broadcast({ type: 'turn_start', sessionId });
  res.json({ ok: true });

  const promptBlocks = [];
  const selfCheckSuffix = settings.selfCheck
    ? settings.uiLang === 'en'
      ? '\n\n(Self-check: verify your solution internally before answering; fix any error or gap, then answer.)'
      : '\n\n(Öz-denetim: yanıtı vermeden önce çözümünü kendi içinde doğrula; hata ya da eksik varsa düzelt, sonra yanıtla.)'
    : '';
  if (text) promptBlocks.push({ type: 'text', text: text + selfCheckSuffix });
  promptBlocks.push(...attachmentBlocks(attachments));
  acp.request('session/prompt', { sessionId, prompt: promptBlocks }, PROMPT_TIMEOUT_MS)
    .then((out) => {
      broadcast({ type: 'turn_end', sessionId, stopReason: out.stopReason, usage: out.usage || null });
    })
    .catch((err) => {
      broadcast({ type: 'turn_error', sessionId, error: err.message, data: err.data });
    })
    .finally(() => {
      busySessions.delete(sessionId);
    });
});

app.post('/api/sessions/:sessionId/cancel', async (req, res) => {
  const { sessionId } = req.params;
  try {
    await withAcp(async () => {});
    acp.notify('session/cancel', { sessionId });
    res.json({ ok: true });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

app.post('/api/sessions/:sessionId/compact', async (req, res) => {
  const { sessionId } = req.params;
  if (busySessions.has(sessionId)) {
    res.status(409).json({ error: 'session is already running a turn' });
    return;
  }
  try {
    await withAcp(async () => {});
  } catch (err) {
    res.status(503).json({ error: err.message });
    return;
  }
  busySessions.add(sessionId);
  broadcast({ type: 'turn_start', sessionId });
  broadcast({ type: 'compaction_requested', sessionId });
  res.json({ ok: true });
  acp.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: '/compact' }] }, PROMPT_TIMEOUT_MS)
    .then((out) => broadcast({ type: 'turn_end', sessionId, stopReason: out.stopReason, usage: out.usage || null }))
    .catch((err) => broadcast({ type: 'turn_error', sessionId, error: err.message, data: err.data }))
    .finally(() => busySessions.delete(sessionId));
});

app.post('/api/sessions/:sessionId/config', async (req, res) => {
  const { sessionId } = req.params;
  const { configId, value } = req.body || {};
  if (!configId || value === undefined) {
    res.status(400).json({ error: 'configId and value are required' });
    return;
  }
  try {
    const out = await withAcp(() => acp.request('session/set_config_option', { sessionId, configId, value }, 60000));
    broadcast({ type: 'config', sessionId, configOptions: out.configOptions, configId, value });
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.post('/api/permission', (req, res) => {
  const { requestId, optionId, cancelled } = req.body || {};
  const entry = pendingPermissions.get(String(requestId));
  if (!entry) {
    res.status(404).json({ error: 'permission request not found' });
    return;
  }
  pendingPermissions.delete(String(requestId));
  if (cancelled) {
    entry.respond({ outcome: { outcome: 'cancelled' } });
  } else {
    entry.respond({ outcome: { outcome: 'selected', optionId } });
  }
  broadcast({ type: 'permission_resolved', requestId, optionId: optionId || null });
  res.json({ ok: true });
});

app.post('/api/goose/restart', async (req, res) => {
  try {
    await restartGoose();
    res.json({ ok: true, port: goose.port });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function withEphemeralSession(fn) {
  const cwd = settings.cwd;
  const created = await withAcp(() => acp.request('session/new', { cwd, mcpServers: [] }, 60000));
  try {
    return await fn(created.sessionId);
  } finally {
    acp.request('session/delete', { sessionId: created.sessionId }, 15000).catch(() => {});
  }
}

app.get('/api/fs', (req, res) => {
  const requested = typeof req.query.path === 'string' && req.query.path ? req.query.path : settings.cwd;
  const abs = path.resolve(requested);
  const showHidden = req.query.hidden === '1';
  try {
    const stat = fs.statSync(abs);
    if (!stat.isDirectory()) {
      res.status(400).json({ error: 'not a directory' });
      return;
    }
    const entries = fs.readdirSync(abs, { withFileTypes: true });
    const dirs = [];
    const files = [];
    for (const entry of entries) {
      if (!showHidden && entry.name.startsWith('.')) continue;
      const full = path.join(abs, entry.name);
      if (entry.isDirectory()) {
        dirs.push({ name: entry.name, path: full, type: 'dir' });
      } else if (entry.isFile()) {
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {
          size = 0;
        }
        files.push({ name: entry.name, path: full, type: 'file', size });
      }
    }
    const collator = new Intl.Collator('tr');
    dirs.sort((a, b) => collator.compare(a.name, b.name));
    files.sort((a, b) => collator.compare(a.name, b.name));
    res.json({
      path: abs,
      parent: path.dirname(abs) === abs ? null : path.dirname(abs),
      home: HOME_DIR,
      cwd: settings.cwd,
      dirs,
      files,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/preferences', async (req, res) => {
  try {
    const out = await withAcp(() => acp.request('_goose/unstable/preferences/read', { keys: [] }, 30000));
    res.json({ values: out.values || [] });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

app.put('/api/preferences', async (req, res) => {
  const { key, value } = req.body || {};
  if (!key) {
    res.status(400).json({ error: 'key is required' });
    return;
  }
  try {
    await withAcp(() =>
      acp.request('_goose/unstable/preferences/save', { values: [{ key, value }] }, 30000)
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.get('/api/extensions', async (req, res) => {
  try {
    const out = await withAcp(() => acp.request('_goose/unstable/config/extensions/list', {}, 60000));
    res.json({ extensions: out.extensions || [], warnings: out.warnings || [] });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

app.post('/api/extensions', async (req, res) => {
  const { extension, enabled } = req.body || {};
  const extOk =
    extension &&
    extension.type === 'mcp'
      ? !!(extension.server && (extension.server.name || extension.server.command || extension.server.url))
      : !!(extension && extension.name);
  if (!extOk) {
    res.status(400).json({ error: 'extension with type and a name (or server.name) is required' });
    return;
  }
  try {
    await withAcp(() =>
      acp.request('_goose/unstable/config/extensions/add', { extension, enabled: enabled !== false }, 60000)
    );
    const out = await acp.request('_goose/unstable/config/extensions/list', {}, 60000);
    res.json({ ok: true, extensions: out.extensions || [], warnings: out.warnings || [] });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.post('/api/extensions/enabled', async (req, res) => {
  const { configKey, enabled } = req.body || {};
  if (!configKey) {
    res.status(400).json({ error: 'configKey is required' });
    return;
  }
  try {
    await withAcp(() =>
      acp.request(
        '_goose/unstable/config/extensions/set-enabled',
        { configKey, enabled: !!enabled },
        30000
      )
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.delete('/api/extensions/:configKey', async (req, res) => {
  try {
    await withAcp(() =>
      acp.request(
        '_goose/unstable/config/extensions/remove',
        { configKey: decodeURIComponent(req.params.configKey) },
        30000
      )
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.post('/api/sessions/:sessionId/rename', async (req, res) => {
  const { sessionId } = req.params;
  const title = (req.body && req.body.title ? String(req.body.title) : '').trim();
  if (!title) {
    res.status(400).json({ error: 'title is required' });
    return;
  }
  try {
    await withAcp(() =>
      acp.request('_goose/unstable/session/rename', { sessionId, title }, 30000)
    );
    res.json({ ok: true, title });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.get('/api/sessions/:sessionId/export', async (req, res) => {
  const { sessionId } = req.params;
  const format = req.query.format === 'markdown' ? 'markdown' : 'json';
  try {
    const out = await withAcp(() =>
      acp.request('_goose/unstable/session/export', { sessionId, format }, 60000)
    );
    res.json({ format, data: out.data || '' });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.delete('/api/sessions/:sessionId', async (req, res) => {
  const { sessionId } = req.params;
  try {
    await withAcp(() => acp.request('session/delete', { sessionId }, 30000));
    broadcast({ type: 'session_deleted', sessionId });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.get('/api/tools', async (req, res) => {
  const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
  try {
    const tools = await withAcp(async () => {
      if (sessionId) {
        const out = await acp.request('_goose/unstable/tools/list', { sessionId }, 60000);
        return out.tools || [];
      }
      return withEphemeralSession(async (ephemeral) => {
        const out = await acp.request('_goose/unstable/tools/list', { sessionId: ephemeral }, 60000);
        return out.tools || [];
      });
    });
    res.json({ tools });
  } catch (err) {
    res.status(503).json({ error: err.message, data: err.data });
  }
});

app.put('/api/permissions', async (req, res) => {
  const { toolPermissions } = req.body || {};
  if (!Array.isArray(toolPermissions)) {
    res.status(400).json({ error: 'toolPermissions array is required' });
    return;
  }
  try {
    await withAcp(() =>
      acp.request('_goose/unstable/tools/permissions/set', { toolPermissions }, 30000)
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.get('/api/prompts', async (req, res) => {
  try {
    const out = await withAcp(() => acp.request('_goose/unstable/config/prompts/list', {}, 30000));
    res.json({ prompts: out.prompts || [] });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

app.put('/api/prompts', async (req, res) => {
  const { name, content } = req.body || {};
  if (!name) {
    res.status(400).json({ error: 'name is required' });
    return;
  }
  try {
    const out = await withAcp(() =>
      acp.request('_goose/unstable/config/prompts/save', { name, content: content || '' }, 30000)
    );
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.post('/api/prompts/reset', async (req, res) => {
  const { name } = req.body || {};
  if (!name) {
    res.status(400).json({ error: 'name is required' });
    return;
  }
  try {
    const out = await withAcp(() =>
      acp.request('_goose/unstable/config/prompts/reset', { name }, 30000)
    );
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.get('/api/commands', async (req, res) => {
  const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
  const cwd = typeof req.query.cwd === 'string' ? req.query.cwd : settings.cwd;
  try {
    const out = await withAcp(() =>
      acp.request('_goose/unstable/slash-commands/list', { cwd, sessionId }, 30000)
    );
    res.json({ commands: out.availableCommands || [] });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

app.get('/api/context', async (req, res) => {
  const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
  if (!sessionId) {
    res.status(400).json({ error: 'sessionId is required' });
    return;
  }
  try {
    const out = await withAcp(() => acp.request('_goose/unstable/context/report', { sessionId }, 30000));
    res.json(out);
  } catch (err) {
    res.status(503).json({ error: err.message, data: err.data });
  }
});

/* ------------------------------------------------------------------ */
/* agents, memory, MCP catalog and reasoning helpers                  */
/* ------------------------------------------------------------------ */

const MCP_CATALOG = [
  {
    id: 'filesystem',
    name: 'Filesystem',
    description: 'Dosya okuma/yazma ve dizin gezinme araçları (MCP referans sunucusu).',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
  },
  {
    id: 'memory',
    name: 'Memory',
    description: 'Kalıcı bilgi grafiği: varlıklar, ilişkiler ve gözlemler.',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
  },
  {
    id: 'git',
    name: 'Git',
    description: 'Yerel depo durumu, diff, log ve commit araçları.',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-git'],
  },
  {
    id: 'fetch',
    name: 'Fetch',
    description: 'Web sayfalarını getirip markdown’a çeviren araç.',
    command: 'uvx',
    args: ['mcp-server-fetch'],
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    description: 'SQLite veritabanında sorgu ve şema inceleme.',
    command: 'uvx',
    args: ['mcp-server-sqlite', '--db-path', './data.db'],
  },
  {
    id: 'sequential-thinking',
    name: 'Sequential Thinking',
    description: 'Adım adım düşünme kaydı tutan planlama sunucusu (test-time reasoning desteği).',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking'],
  },
  {
    id: 'time',
    name: 'Time',
    description: 'Saat dilimi dönüşümleri ve güncel zaman araçları.',
    command: 'uvx',
    args: ['mcp-server-time'],
  },
  {
    id: 'github',
    name: 'GitHub',
    description: 'Depo, issue ve PR araçları (GITHUB_PERSONAL_ACCESS_TOKEN gerekir).',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
  },
];

app.get('/api/mcp/catalog', async (req, res) => {
  let installed = [];
  try {
    const out = await withAcp(() => acp.request('_goose/unstable/config/extensions/list', {}, 60000));
    installed = (out.extensions || []).map((entry) => {
      const ext = entry.extension || {};
      const server = ext.server || {};
      return {
        name: ext.name || ext.display_name || '',
        command: [server.command, ...(server.args || [])].filter(Boolean).join(' '),
        enabled: !!entry.enabled,
        configKey: entry.configKey,
      };
    });
  } catch {
    installed = [];
  }
  res.json({ catalog: MCP_CATALOG, installed });
});

app.get('/api/agents', async (req, res) => {
  const cwd = typeof req.query.cwd === 'string' && req.query.cwd ? req.query.cwd : settings.cwd;
  try {
    const out = await withAcp(() =>
      acp.request('_goose/unstable/agent-mentions/list', { cwd }, 30000)
    );
    res.json({ cwd, agents: out.agents || [] });
  } catch (err) {
    res.status(503).json({ error: err.message, data: err.data });
  }
});

app.post('/api/agents', async (req, res) => {
  const { name, description, instructions } = req.body || {};
  const clean = String(name || '').trim();
  if (!clean) {
    res.status(400).json({ error: 'name is required' });
    return;
  }
  const slug = clean
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'agent';
  const dir = path.join(settings.cwd, '.goose', 'agents');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${slug}.md`);
    const yamlValue = (value) => JSON.stringify(String(value).replace(/\s+/g, ' ').trim());
    const body = `---\nname: ${yamlValue(clean)}\ndescription: ${yamlValue(description || clean)}\n---\n${instructions || ''}\n`;
    fs.writeFileSync(file, body, 'utf8');
    res.json({ ok: true, path: file, slug });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/memory', (req, res) => {
  const target = typeof req.query.path === 'string' && req.query.path ? req.query.path : path.join(settings.cwd, 'MEMORY.md');
  const abs = path.resolve(target);
  try {
    const exists = fs.existsSync(abs);
    res.json({ path: abs, exists, content: exists ? fs.readFileSync(abs, 'utf8') : '' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/memory', (req, res) => {
  const target = req.body && req.body.path ? req.body.path : path.join(settings.cwd, 'MEMORY.md');
  const abs = path.resolve(String(target));
  try {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, String((req.body && req.body.content) || ''), 'utf8');
    res.json({ ok: true, path: abs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

let memoryJob = { running: false, startedAt: null, error: null };

app.get('/api/memory/status', (req, res) => {
  res.json(memoryJob);
});

const MEMORY_INSTRUCTIONS = [
  'Aşağıdaki oturum dökümünden kalıcı hafıza çıkar.',
  '',
  'Görev:',
  '1. MEMORY.md dosyasını oku (working dir içinde; yoksa oluştur).',
  '2. Dökümden yalnızca tekrar kullanılabilir bilgileri seç: proje kararları, kurallar, komutlar, tuzaklar, dosya/klasör yapısı, API uçları, kullanıcı tercihleri.',
  '3. MEMORY.md içeriğini birleştir: tekrarları kaldır, çelişkileri güncelle, en fazla 80 satır tut. Başlıklar: ## Proje, ## Komutlar, ## Kararlar, ## Tuzaklar, ## Tercihler.',
  '4. Yazma aracıyla MEMORY.md dosyasını güncelle; başka dosya değiştirme. Son olarak eklediğin satır sayısını tek cümlede söyle.',
  '',
  'Oturum dökümü:',
  '',
].join('\n');

app.post('/api/memory/consolidate', async (req, res) => {
  const sessionId = (req.body && req.body.sessionId) || '';
  if (memoryJob.running) {
    res.status(409).json({ error: 'hafıza işlemi zaten çalışıyor' });
    return;
  }
  if (!sessionId) {
    res.status(400).json({ error: 'sessionId is required' });
    return;
  }
  try {
    await withAcp(async () => {});
  } catch (err) {
    res.status(503).json({ error: err.message });
    return;
  }

  memoryJob = { running: true, startedAt: new Date().toISOString(), error: null };
  broadcast({ type: 'memory_progress', state: 'started' });
  res.json({ ok: true });

  (async () => {
    let ephemeral = null;
    try {
      const exported = await acp.request('_goose/unstable/session/export', { sessionId, format: 'markdown' }, 60000);
      let transcript = exported.data || '';
      if (transcript.length > 60000) transcript = transcript.slice(0, 60000) + '\n\n[... döküm kısaltıldı ...]';
      try {
        const current = await acp.request('_goose/unstable/config/read', { key: 'CONTEXT_FILE_NAMES' }, 15000);
        const list = Array.isArray(current.value) ? current.value.map(String) : ['.goosehints', 'AGENTS.md'];
        if (!list.includes('MEMORY.md')) {
          await acp.request(
            '_goose/unstable/config/upsert',
            { key: 'CONTEXT_FILE_NAMES', value: [...list, 'MEMORY.md'] },
            15000
          );
        }
      } catch {
        /* best effort: memory file still usable via tools */
      }
      const created = await acp.request('session/new', { cwd: settings.cwd, mcpServers: [] }, 60000);
      ephemeral = created.sessionId;
      await acp.request(
        'session/prompt',
        {
          sessionId: ephemeral,
          prompt: [{ type: 'text', text: `${MEMORY_INSTRUCTIONS}${transcript}` }],
        },
        PROMPT_TIMEOUT_MS
      );
      const content = fs.existsSync(path.join(settings.cwd, 'MEMORY.md'))
        ? fs.readFileSync(path.join(settings.cwd, 'MEMORY.md'), 'utf8')
        : '';
      memoryJob = { running: false, startedAt: memoryJob.startedAt, error: null };
      broadcast({ type: 'memory_progress', state: 'done', path: path.join(settings.cwd, 'MEMORY.md'), content });
    } catch (err) {
      memoryJob = { running: false, startedAt: memoryJob.startedAt, error: err.message };
      broadcast({ type: 'memory_progress', state: 'error', error: err.message });
    } finally {
      if (ephemeral) acp.request('session/delete', { sessionId: ephemeral }, 15000).catch(() => {});
    }
  })();
});

/* ------------------------------------------------------------------ */
/* model discovery & management                                       */
/* ------------------------------------------------------------------ */

const LOCAL_MODEL_ENDPOINTS = [
  { id: 'unsloth', name: 'Unsloth Studio', base: 'http://127.0.0.1:8888', modelsUrl: 'http://127.0.0.1:8888/v1/models' },
  { id: 'freellmapi', name: 'FreeLLMAPI', base: 'http://127.0.0.1:3001', modelsUrl: 'http://127.0.0.1:3001/v1/models', authEnv: 'FREELLM_API_KEY' },
  { id: 'ollama', name: 'Ollama', base: 'http://127.0.0.1:11434', modelsUrl: 'http://127.0.0.1:11434/api/tags' },
  { id: 'lmstudio', name: 'LM Studio', base: 'http://127.0.0.1:1234', modelsUrl: 'http://127.0.0.1:1234/v1/models' },
  { id: 'llamacpp', name: 'llama.cpp', base: 'http://127.0.0.1:8081', modelsUrl: 'http://127.0.0.1:8081/v1/models' },
];

function readCustomProviderFile(providerId) {
  const file = path.join(HOME_DIR, '.config', 'goose', 'custom_providers', `${providerId}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    return { file, data: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return null;
  }
}

function writeCustomProviderFile(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function readSecretValue(key) {
  const file = path.join(HOME_DIR, '.config', 'goose', 'secrets.yaml');
  if (!fs.existsSync(file)) return null;
  try {
    const line = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .find((l) => l.startsWith(`${key}:`));
    return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, '') : null;
  } catch {
    return null;
  }
}

async function scanLocalModels() {
  const results = [];
  await Promise.all(
    LOCAL_MODEL_ENDPOINTS.map(async (endpoint) => {
      try {
        const headers = {};
        if (endpoint.authEnv) {
          const secret = readSecretValue(endpoint.authEnv) || process.env[endpoint.authEnv];
          if (secret) headers.Authorization = `Bearer ${secret}`;
        }
        const res = await fetch(endpoint.modelsUrl, { headers, signal: AbortSignal.timeout(2500) });
        if (!res.ok) return;
        const data = await res.json();
        let ids = [];
        if (Array.isArray(data.data)) ids = data.data.map((m) => m.id).filter(Boolean);
        else if (Array.isArray(data.models)) ids = data.models.map((m) => m.name || m.model).filter(Boolean);
        if (!ids.length) return;
        results.push({ source: endpoint.id, name: endpoint.name, base: endpoint.base, models: ids.slice(0, 200) });
      } catch {
        /* endpoint not running */
      }
    })
  );
  return results;
}

function readSecretEnvKeys() {
  const file = path.join(HOME_DIR, '.config', 'goose', 'secrets.yaml');
  if (!fs.existsSync(file)) return [];
  try {
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .map((line) => line.match(/^([A-Za-z0-9_]+):/))
      .filter(Boolean)
      .map((match) => match[1]);
  } catch {
    return [];
  }
}

app.get('/api/secrets', async (req, res) => {
  let providerSecrets = [];
  try {
    const out = await withAcp(() => acp.request('_goose/unstable/providers/secrets/list', {}, 30000));
    providerSecrets = out.secrets || [];
  } catch {
    providerSecrets = [];
  }
  const storedKeys = readSecretEnvKeys();
  providerSecrets = providerSecrets.filter((secret) => !storedKeys.includes(secret.name));
  const stored = storedKeys.map((key) => ({
    id: `env:${key}`,
    provider: 'environment',
    providerDisplayName: 'goose gizli deposu',
    name: key,
    storage: 'secrets.yaml',
    status: 'configured',
    configured: true,
    hasSecret: true,
    canDelete: true,
    canConfigure: false,
  }));
  res.json({ secrets: [...stored, ...providerSecrets] });
});

app.delete('/api/secrets/:id', async (req, res) => {
  const id = decodeURIComponent(req.params.id);
  try {
    if (id.startsWith('env:')) {
      await withAcp(() =>
        acp.request('_goose/unstable/config/remove', { key: id.slice(4), isSecret: true }, 30000)
      );
    } else {
      await withAcp(() => acp.request('_goose/unstable/providers/secrets/delete', { id }, 30000));
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.post('/api/providers/custom', async (req, res) => {
  const { displayName, engine, apiUrl, apiKey, models, requiresAuth } = req.body || {};
  if (!displayName || !apiUrl) {
    res.status(400).json({ error: 'displayName and apiUrl are required' });
    return;
  }
  const modelList = (Array.isArray(models) ? models : String(models || '').split(','))
    .map((m) => String(m).trim())
    .filter(Boolean);
  try {
    const out = await withAcp(() =>
      acp.request('_goose/unstable/providers/custom/create', {
        engine: engine || 'openai',
        displayName,
        apiUrl,
        apiKey: apiKey || undefined,
        requiresAuth: requiresAuth === undefined ? !!apiKey : !!requiresAuth,
        models: modelList,
        supportsStreaming: true,
        headers: {},
        toolshim: false,
      }, 60000)
    );
    try {
      await withAcp(() =>
        acp.request('_goose/unstable/providers/inventory/refresh', { providerIds: [out.providerId] }, 60000)
      );
    } catch {
      /* best effort */
    }
    const entries = await acp.request('_goose/unstable/providers/list', {}, 60000).catch(() => ({ entries: [] }));
    res.json({ ok: true, providerId: out.providerId, entries: entries.entries || [] });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.delete('/api/providers/custom/:providerId', async (req, res) => {
  try {
    await withAcp(() =>
      acp.request('_goose/unstable/providers/custom/delete', { providerId: decodeURIComponent(req.params.providerId) }, 30000)
    );
    try {
      await acp.request('_goose/unstable/providers/inventory/refresh', { providerIds: [] }, 60000);
    } catch {
      /* best effort */
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.get('/api/models/discover', async (req, res) => {
  const providerId = typeof req.query.providerId === 'string' ? req.query.providerId : '';
  const payload = { providerId, live: [], local: [], error: null };
  if (providerId) {
    try {
      const out = await withAcp(() =>
        acp.request('_goose/unstable/providers/supported-models/list', { providerId }, 45000)
      );
      payload.live = out.models || [];
    } catch (err) {
      payload.error = err.message;
    }
    const custom = readCustomProviderFile(providerId);
    if (custom) {
      payload.customModels = (custom.data.models || []).map((m) => (typeof m === 'string' ? m : m.name));
      payload.baseUrl = custom.data.base_url || null;
    }
  }
  payload.local = await scanLocalModels();
  payload.extras = settings.extraModels || {};
  res.json(payload);
});

app.post('/api/models', async (req, res) => {
  const { providerId, model } = req.body || {};
  const name = (model && (model.name || model.id) ? String(model.name || model.id) : '').trim();
  if (!providerId || !name) {
    res.status(400).json({ error: 'providerId and model.name are required' });
    return;
  }
  const entry = {
    name,
    context_limit: Number(model.context_limit) > 0 ? Number(model.context_limit) : 131072,
    supports_vision: !!model.supports_vision,
    reasoning: !!model.reasoning,
  };
  const custom = readCustomProviderFile(providerId);
  try {
    if (custom) {
      const models = Array.isArray(custom.data.models) ? custom.data.models : [];
      const exists = models.some((m) => (typeof m === 'string' ? m : m.name) === name);
      if (!exists) {
        models.push(entry);
        custom.data.models = models;
        writeCustomProviderFile(custom.file, custom.data);
      }
      try {
        await withAcp(() =>
          acp.request('_goose/unstable/providers/inventory/refresh', { providerIds: [providerId] }, 60000)
        );
      } catch {
        /* refresh is best effort */
      }
      res.json({ ok: true, stored: 'provider-file', models: models.map((m) => (typeof m === 'string' ? m : m.name)) });
      return;
    }
    settings.extraModels = settings.extraModels || {};
    const list = settings.extraModels[providerId] || [];
    if (!list.includes(name)) list.push(name);
    settings.extraModels[providerId] = list;
    writeSettings(settings);
    res.json({ ok: true, stored: 'web-ui', models: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/models/local', async (req, res) => {
  const { source, model, contextLimit } = req.body || {};
  const endpoint = LOCAL_MODEL_ENDPOINTS.find((e) => e.id === source);
  const name = String(model || '').trim();
  if (!endpoint || !name) {
    res.status(400).json({ error: 'source and model are required' });
    return;
  }
  try {
    // 1) existing custom provider pointing at this local base?
    const customDir = path.join(HOME_DIR, '.config', 'goose', 'custom_providers');
    let providerId = null;
    if (fs.existsSync(customDir)) {
      for (const file of fs.readdirSync(customDir).filter((f) => f.endsWith('.json'))) {
        const parsed = readCustomProviderFile(file.replace(/\.json$/, ''));
        if (parsed && String(parsed.data.base_url || '').includes(endpoint.base.replace('http://', ''))) {
          providerId = file.replace(/\.json$/, '');
          const models = Array.isArray(parsed.data.models) ? parsed.data.models : [];
          if (!models.some((m) => (typeof m === 'string' ? m : m.name) === name)) {
            models.push({
              name,
              context_limit: Number(contextLimit) > 0 ? Number(contextLimit) : 131072,
              supports_vision: /vision|vl|llava/i.test(name),
              reasoning: /r1|reason|think/i.test(name),
            });
            parsed.data.models = models;
            writeCustomProviderFile(parsed.file, parsed.data);
          }
          break;
        }
      }
    }
    if (!providerId) {
      // 2) builtin provider already covers this local endpoint? keep it as an extra model
      const builtinForSource = { ollama: 'ollama', lmstudio: 'lmstudio' }[source];
      if (builtinForSource) {
        try {
          const list = await withAcp(() => acp.request('_goose/unstable/providers/list', { providerIds: [builtinForSource] }, 30000));
          if (list.entries && list.entries.length) {
            settings.extraModels = settings.extraModels || {};
            const extras = settings.extraModels[builtinForSource] || [];
            if (!extras.includes(name)) extras.push(name);
            settings.extraModels[builtinForSource] = extras;
            writeSettings(settings);
            res.json({ ok: true, providerId: builtinForSource });
            return;
          }
        } catch {
          /* fall through to custom provider */
        }
      }
      // 3) create a new declarative provider for this local endpoint
      const created = await withAcp(() =>
        acp.request('_goose/unstable/providers/custom/create', {
          engine: 'openai',
          displayName: `${endpoint.name} (Local)`,
          apiUrl: `${endpoint.base}/v1`,
          requiresAuth: false,
          models: [name],
          supportsStreaming: true,
          headers: {},
          toolshim: false,
        }, 60000)
      );
      providerId = created.providerId;
    }
    try {
      await withAcp(() => acp.request('_goose/unstable/providers/inventory/refresh', { providerIds: [providerId] }, 60000));
    } catch {
      /* best effort */
    }
    res.json({ ok: true, providerId });
  } catch (err) {
    res.status(400).json({ error: err.message, data: err.data });
  }
});

app.delete('/api/models', (req, res) => {
  const providerId = typeof req.query.providerId === 'string' ? req.query.providerId : '';
  const name = typeof req.query.name === 'string' ? req.query.name : '';
  if (!providerId || !name) {
    res.status(400).json({ error: 'providerId and name are required' });
    return;
  }
  const custom = readCustomProviderFile(providerId);
  try {
    if (custom) {
      const models = (custom.data.models || []).filter((m) => (typeof m === 'string' ? m : m.name) !== name);
      custom.data.models = models;
      writeCustomProviderFile(custom.file, custom.data);
    }
    if (settings.extraModels && settings.extraModels[providerId]) {
      settings.extraModels[providerId] = settings.extraModels[providerId].filter((m) => m !== name);
      writeSettings(settings);
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, acp: acp.isOpen(), goosePort: goose.port, dir: __dirname.replace(/\\/g, '/') });
});

let actualPort = null;

async function main() {
  const preferred = Number(process.env.PORT || 0);
  actualPort = preferred && (await isPortFree(preferred)) ? preferred : await findFreePort(7331, 7450);

  server.listen(actualPort, '127.0.0.1', async () => {
    log(`goose web UI  →  http://127.0.0.1:${actualPort}`);
    try {
      await acp.connect();
      log(`ACP connected to goose serve on port ${goose.port} (goose ${goose.version || 'unknown'})`);
    } catch (err) {
      log(`ACP connect failed: ${err.message}`);
    }
  });

  const shutdown = () => {
    log('shutting down');
    acp.close();
    if (goose.child) {
      try {
        goose.child.kill('SIGTERM');
      } catch {
        /* ignore */
      }
    }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  log('fatal:', err.message);
  process.exit(1);
});
