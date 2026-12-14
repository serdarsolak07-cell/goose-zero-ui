/* goose web UI — frontend */
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  const state = {
    connected: false,
    version: null,
    app: null,
    defaults: { providerId: null, modelId: null },
    providers: [],
    sessions: [],
    currentId: null,
    sessionsById: new Map(),
    busy: new Set(),
    pendingPermissions: new Map(),
    ws: null,
    settingsOpen: false,
    settingsCwd: '',
    settingsMode: 'auto',
    settingsTab: 'general',
    attachments: [],
    commands: [],
    commandsLoaded: false,
    autoCompactThreshold: 1,
    thinkingEffort: 'off',
    selfCheck: false,
    picker: { path: null, selected: new Set(), data: null },
    agents: [],
    agentsLoaded: false,
    mcpCatalog: null,
    memory: null,
    modelExtras: {},
    modelAddProvider: null,
    secrets: [],
  };

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */

  function h(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else node.setAttribute(key, value);
    }
    for (const child of [].concat(children)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inline(text) {
    let out = escapeHtml(text);
    out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    out = out.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    return out;
  }

  function mdToHtml(text) {
    const lines = String(text || '').split('\n');
    const out = [];
    let inCode = false;
    let codeLang = '';
    let codeBuf = [];
    let listType = null;
    let para = [];

    const flushPara = () => {
      if (para.length) {
        out.push(`<p>${inline(para.join('\n')).replace(/\n/g, '<br>')}</p>`);
        para = [];
      }
    };
    const flushList = () => {
      if (listType) {
        out.push(`</${listType}>`);
        listType = null;
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.replace(/\t/g, '  ');
      if (inCode) {
        if (/^\s*```/.test(line)) {
          out.push(`<pre><code class="lang-${escapeHtml(codeLang)}">${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
          inCode = false;
          codeBuf = [];
        } else {
          codeBuf.push(rawLine);
        }
        continue;
      }
      if (/^\s*```/.test(line)) {
        flushPara();
        flushList();
        inCode = true;
        codeLang = line.replace(/^\s*```/, '').trim();
        continue;
      }
      if (!line.trim()) {
        flushPara();
        flushList();
        continue;
      }
      const heading = line.match(/^(#{1,4})\s+(.*)$/);
      if (heading) {
        flushPara();
        flushList();
        const level = Math.min(heading[1].length + 2, 6);
        out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
        continue;
      }
      const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
      if (bullet) {
        flushPara();
        if (listType !== 'ul') {
          flushList();
          out.push('<ul>');
          listType = 'ul';
        }
        out.push(`<li>${inline(bullet[1])}</li>`);
        continue;
      }
      const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
      if (numbered) {
        flushPara();
        if (listType !== 'ol') {
          flushList();
          out.push('<ol>');
          listType = 'ol';
        }
        out.push(`<li>${inline(numbered[2])}</li>`);
        continue;
      }
      const quote = line.match(/^\s*>\s?(.*)$/);
      if (quote) {
        flushPara();
        flushList();
        out.push(`<blockquote>${inline(quote[1])}</blockquote>`);
        continue;
      }
      flushList();
      para.push(line);
    }
    if (inCode && codeBuf.length) {
      out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
    }
    flushPara();
    flushList();
    return out.join('\n');
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const err = new Error((data && (data.data || data.error)) || `HTTP ${res.status}`);
      err.data = data;
      throw err;
    }
    return data;
  }

  function toast(message, kind = '') {
    const node = h('div', { class: `toast ${kind}`.trim(), text: message });
    $('#toasts').append(node);
    setTimeout(() => {
      node.style.opacity = '0';
      node.style.transition = 'opacity .2s';
      setTimeout(() => node.remove(), 220);
    }, kind === 'bad' ? 6000 : 3200);
  }

  function dirName(p) {
    if (!p) return '';
    const parts = String(p).replace(/\/+$/, '').split('/');
    return parts[parts.length - 1] || p;
  }

  function uiLang() {
    return window.GooseI18n && window.GooseI18n.getLang() === 'en' ? 'en' : 'tr';
  }

  function tr2(tr, en) {
    return uiLang() === 'en' ? en : tr;
  }

  function timeAgo(iso) {
    if (!iso) return '';
    const then = new Date(iso).getTime();
    if (!then) return '';
    const diff = Date.now() - then;
    const min = Math.round(diff / 60000);
    if (min < 1) return tr2('şimdi', 'now');
    if (min < 60) return `${min} ${tr2('dk', 'min')}`;
    const hours = Math.round(min / 60);
    if (hours < 24) return `${hours} ${tr2('sa', 'h')}`;
    const days = Math.round(hours / 24);
    if (days < 30) return `${days} ${tr2('gün', 'days')}`;
    return new Date(iso).toLocaleDateString(uiLang() === 'en' ? 'en-GB' : 'tr-TR');
  }

  function dayGroup(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return tr2('Daha eski', 'Older');
    const now = new Date();
    const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const delta = Math.round((startOf(now) - startOf(d)) / 86400000);
    if (delta <= 0) return tr2('Bugün', 'Today');
    if (delta === 1) return tr2('Dün', 'Yesterday');
    if (delta < 7) return tr2('Bu hafta', 'This week');
    if (delta < 30) return tr2('Bu ay', 'This month');
    return tr2('Daha eski', 'Older');
  }

  function providerLabel(id) {
    const found = state.providers.find((p) => p.providerId === id);
    return found ? found.providerName : id || '—';
  }

  function providerEntry(id) {
    return state.providers.find((p) => p.providerId === id) || null;
  }

  /* ------------------------------------------------------------------ */
  /* websocket                                                           */
  /* ------------------------------------------------------------------ */

  function connectWs() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    state.ws = ws;

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      handleServerMessage(msg);
    });

    ws.addEventListener('close', () => {
      setConnected(false);
      setTimeout(connectWs, 1200);
    });
    ws.addEventListener('error', () => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    });
  }

  function handleServerMessage(msg) {
    switch (msg.type) {
      case 'hello':
        setConnected(!!msg.connected);
        if (msg.version) setVersion(msg.version);
        if (Array.isArray(msg.busy)) msg.busy.forEach((id) => setRunning(id, true));
        break;
      case 'acp':
        setConnected(!!msg.connected);
        if (msg.connected) refreshSessions();
        break;
      case 'update':
        handleUpdate(msg.params);
        break;
      case 'permission':
        handlePermission(msg.requestId, msg.params);
        break;
      case 'permission_resolved':
        resolvePermissionCard(msg.requestId, msg.optionId ? PERMISSION_LABELS[msg.optionId] || msg.optionId : 'yanıtlandı');
        break;
      case 'permission_timeout':
        resolvePermissionCard(msg.requestId, 'süre doldu');
        break;
      case 'turn_start':
        setRunning(msg.sessionId, true);
        break;
      case 'memory_progress':
        if (msg.state === 'done') toast('Hafıza güncellendi: MEMORY.md', 'ok');
        else if (msg.state === 'error') toast(`Hafıza işlemi başarısız: ${msg.error}`, 'bad');
        if (state.settingsOpen && state.settingsTab === 'memory') {
          api('/api/memory').then((m) => { state.memory = m; if (state.settingsTab === 'memory') renderSettingsBody(); }).catch(() => {});
        }
        break;
      case 'compaction_requested':
        addNotice(msg.sessionId, 'Bağlam özetleniyor…');
        break;
      case 'session_deleted':
        state.sessionsById.delete(msg.sessionId);
        if (state.currentId === msg.sessionId) newChat();
        refreshSessions();
        break;
      case 'turn_end':
      case 'turn_error':
        setRunning(msg.sessionId, false);
        if (msg.type === 'turn_error') {
          addErrorMessage(msg.sessionId, msg.data || msg.error);
        }
        if (msg.type === 'turn_end' && msg.usage) {
          const s = state.sessionsById.get(msg.sessionId);
          if (s) s.usage = { used: msg.usage.totalTokens || msg.usage.inputTokens || s.usage?.used, size: s.usage?.size };
        }
        renderUsage();
        refreshSessions();
        break;
      case 'config': {
        const s = state.sessionsById.get(msg.sessionId);
        if (s && msg.configOptions) s.configOptions = msg.configOptions;
        if (msg.sessionId === state.currentId) renderHeader();
        break;
      }
      case 'defaults':
        if (msg.defaults) {
          state.defaults = msg.defaults;
          renderHeader();
        }
        break;
    }
  }

  function setConnected(value) {
    state.connected = value;
    const box = $('#conn-status');
    box.classList.toggle('online', value);
    box.classList.toggle('offline', !value);
    $('#conn-text').textContent = value ? 'goose bağlı' : 'bağlantı yok';
  }

  function setVersion(v) {
    state.version = v;
    $('#version').textContent = v ? `goose ${v}` : '';
  }

  /* ------------------------------------------------------------------ */
  /* session state                                                       */
  /* ------------------------------------------------------------------ */

  function ensureSession(id, extra = {}) {
    let s = state.sessionsById.get(id);
    if (!s) {
      s = {
        id,
        cwd: extra.cwd || state.app?.cwd || '',
        title: extra.title || 'Yeni sohbet',
        modes: extra.modes || null,
        configOptions: extra.configOptions || null,
        usage: null,
        messages: [],
        running: false,
        loaded: false,
        replaying: false,
      };
      state.sessionsById.set(id, s);
    } else {
      if (extra.modes) s.modes = extra.modes;
      if (extra.configOptions) s.configOptions = extra.configOptions;
      if (extra.cwd) s.cwd = extra.cwd;
    }
    return s;
  }

  function currentSession() {
    return state.currentId ? state.sessionsById.get(state.currentId) : null;
  }

  function setRunning(sessionId, running) {
    if (running) state.busy.add(sessionId);
    else state.busy.delete(sessionId);
    const s = state.sessionsById.get(sessionId);
    if (s) s.running = running;
    if (sessionId === state.currentId) renderComposerState();
    renderSessionList();
  }

  function sessionMode(s) {
    if (!s) return state.settingsMode;
    if (s.modes?.currentModeId) return s.modes.currentModeId;
    return state.settingsMode;
  }

  /* ------------------------------------------------------------------ */
  /* header + sidebar                                                    */
  /* ------------------------------------------------------------------ */

  function renderHeader() {
    const s = currentSession();
    $('#chat-title').textContent = s ? s.title || 'Sohbet' : 'Yeni sohbet';
    $('#chat-title').title = s ? s.title || '' : '';
    $('#chat-sub').textContent = s ? dirName(s.cwd) || s.cwd : '';

    const mode = sessionMode(s);
    $('#chip-mode-text').textContent = mode;
    $('#chip-mode').title = `Onay modu: ${mode} — tıklayarak değiştir`;

    const effort = currentEffort(s);
    $('#chip-effort-text').textContent = `düşünme: ${effort}`;
    $('#chip-effort').title = `Düşünme yoğunluğu: ${effort} — tıklayarak değiştir (test-time compute)`;
    $('#chip-effort').classList.toggle('ghost', effort === 'off');

    const providerId = currentProviderId(s);
    const modelId = currentModelId(s);
    $('#chip-model-text').textContent = modelId || (providerId ? providerLabel(providerId) : 'model seçilmedi');
    $('#chip-model').title = providerId ? `${providerLabel(providerId)} · ${modelId || 'varsayılan model'}` : 'Model seç';
    $('#chip-model').classList.toggle('warn', !providerId);

    $('#chip-cwd').textContent = dirName(s ? s.cwd : state.app?.cwd) || '—';
    $('#chip-cwd').title = s ? s.cwd : state.app?.cwd || '';

    renderUsage();
  }

  function currentEffort(s) {
    if (s && s.configOptions) {
      const opt = s.configOptions.find((o) => o.id === 'thinking_effort');
      if (opt && opt.currentValue) return opt.currentValue;
    }
    return state.thinkingEffort || 'off';
  }

  function currentProviderId(s) {
    if (s && s.configOptions) {
      const opt = s.configOptions.find((o) => o.id === 'provider');
      if (opt && opt.currentValue) return opt.currentValue;
    }
    return state.defaults.providerId;
  }

  function currentModelId(s) {
    if (s && s.configOptions) {
      const opt = s.configOptions.find((o) => o.id === 'model');
      if (opt && opt.currentValue) return opt.currentValue;
    }
    return state.defaults.modelId;
  }

  function renderUsage() {
    const s = currentSession();
    const box = $('#usage');
    if (!s || !s.usage || !s.usage.used) {
      box.textContent = '';
      return;
    }
    const used = Number(s.usage.used) || 0;
    const size = Number(s.usage.size) || 0;
    const pct = size ? Math.min(100, Math.round((used / size) * 100)) : 0;
    if (size && state.autoCompactThreshold < 1 && pct >= Math.round(state.autoCompactThreshold * 100)) {
      box.title = `Bağlam %${pct} dolu — eşik aşıldı, goose otomatik özetleyecek.`;
    }
    box.innerHTML = '';
    if (size) {
      const bar = h('span', { class: 'bar' }, [h('i', { style: `width:${pct}%` })]);
      box.append(bar);
    }
    box.append(document.createTextNode(`${used.toLocaleString('tr-TR')}${size ? ' / ' + size.toLocaleString('tr-TR') : ''} token`));
  }

  function renderSessionList() {
    const list = $('#session-list');
    list.innerHTML = '';
    const sessions = state.sessions.slice();
    if (!sessions.length) {
      list.append(h('div', { class: 'list-empty', text: state.connected ? 'Henüz sohbet yok.' : 'goose bekleniyor…' }));
      return;
    }
    let group = null;
    for (const item of sessions) {
      const g = dayGroup(item.updatedAt);
      if (g !== group) {
        group = g;
        list.append(h('div', { class: 'group-label', text: g }));
      }
      const active = item.sessionId === state.currentId;
      const running = state.busy.has(item.sessionId);
      const cached = state.sessionsById.get(item.sessionId);
      const cachedTitle = cached && cached.title && cached.title !== 'Sohbet' ? cached.title : '';
      const title =
        item.title && item.title !== 'New Chat'
          ? item.title
          : cachedTitle || (item.title === 'New Chat' ? 'Yeni sohbet' : item.title || 'Adsız sohbet');
      const meta = `${dirName(item.cwd) || item.cwd} · ${timeAgo(item.updatedAt)}`;
      const btn = h(
        'button',
        {
          class: `session-item${active ? ' active' : ''}`,
          onclick: () => openSession(item.sessionId, item.cwd),
          title: `${title}\n${item.cwd}`,
        },
        [
          h('div', { class: 's-title' }, [running ? h('span', { class: 's-badge' }) : null, title]),
          h('div', { class: 's-meta', text: meta }),
        ]
      );
      list.append(btn);
    }
  }

  async function refreshSessions() {
    try {
      const out = await api('/api/sessions');
      state.sessions = out.sessions || [];
      for (const item of state.sessions) {
        const s = state.sessionsById.get(item.sessionId);
        if (s) {
          const firstUser = s.messages.find((m) => m.role === 'user' && m.text);
          s.title = item.title && item.title !== 'New Chat' ? item.title : firstUser ? firstUser.text.slice(0, 60) : s.title;
          if (item.cwd) s.cwd = item.cwd;
        }
      }
      renderSessionList();
      renderHeader();
    } catch (err) {
      $('#session-list').innerHTML = '';
      $('#session-list').append(h('div', { class: 'list-empty', text: 'Sohbet listesi alınamadı.' }));
    }
  }

  async function loadProviders() {
    try {
      const out = await api('/api/providers');
      state.providers = out.entries || [];
    } catch {
      state.providers = [];
    }
    return state.providers;
  }

  /* ------------------------------------------------------------------ */
  /* chat rendering                                                      */
  /* ------------------------------------------------------------------ */

  function transcript() {
    return $('#transcript');
  }

  function threadRoot() {
    let root = transcript().querySelector('.thread');
    if (!root) {
      transcript().innerHTML = '';
      root = h('div', { class: 'thread' });
      transcript().append(root);
    }
    return root;
  }

  function clearThread() {
    transcript().innerHTML = '';
  }

  function atBottom() {
    const t = transcript();
    return t.scrollHeight - t.scrollTop - t.clientHeight < 120;
  }

  function scrollBottom(force = false) {
    const t = transcript();
    if (force || atBottom()) t.scrollTop = t.scrollHeight;
  }

  function renderEmpty() {
    clearThread();
    const starters = [
      'Bu depoyu incele ve kısa bir özet çıkar',
      'Projeyi derle ve hataları düzelt',
      'Son değişiklikleri gözden geçir',
    ];
    const wrap = h('div', { class: 'empty' }, [
      h('div', { class: 'empty-mark' }, [
        h('span', { html: '<svg width="34" height="34" viewBox="0 0 20 20" fill="none"><path d="M10 1.5 3 5.6v8.8L10 18.5l7-4.1V5.6L10 1.5Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.2" fill="currentColor"/></svg>' }),
      ]),
      h('h2', { text: 'goose ile çalışmaya başla' }),
      h('p', { text: 'Yerel modelinle konuş, dosyaları düzenle, komut çalıştır. Sağlayıcı ve model seçimi Ayarlar bölümünde.' }),
      h(
        'div',
        { class: 'starters' },
        starters.map((text) => h('button', { class: 'starter', text, onclick: () => { $('#input').value = text; sendMessage(); } }))
      ),
    ]);
    transcript().append(wrap);
  }

  function ensureThread() {
    if (!transcript().querySelector('.thread')) {
      clearThread();
      transcript().append(h('div', { class: 'thread' }));
    }
    return transcript().querySelector('.thread');
  }

  function addMessage(session, message) {
    session.messages.push(message);
    if (state.currentId === session.id) {
      if (transcript().querySelector('.empty')) clearThread();
      transcript().querySelectorAll('.placeholder-note').forEach((n) => n.remove());
      const root = ensureThread();
      root.append(message.node);
      scrollBottom();
    }
    return message;
  }

  function makeUserMessage(text, attachments) {
    const bubble = h('div', { class: 'bubble' });
    if (text) bubble.append(document.createTextNode(text));
    if (attachments && attachments.length) {
      const chips = h('div', { class: 'u-attach' });
      for (const item of attachments) {
        chips.append(h('span', { text: `${item.type === 'dir' ? 'klasör' : 'dosya'} · ${item.path}` }));
      }
      bubble.append(chips);
    }
    const node = h('div', { class: 'msg msg-user' }, [bubble]);
    return { role: 'user', text, attachments, node };
  }

  function makeAssistantMessage(mid) {
    const body = h('div', { class: 'md' });
    const node = h('div', { class: 'msg msg-assistant' }, [
      h('div', { class: 'role' }, [
        h('span', { class: 'mark', html: '<svg width="12" height="12" viewBox="0 0 20 20" fill="none"><path d="M10 1.5 3 5.6v8.8L10 18.5l7-4.1V5.6L10 1.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.2" fill="currentColor"/></svg>' }),
        'goose',
      ]),
      body,
    ]);
    return { role: 'assistant', mid, text: '', node, body };
  }

  function updateAssistantMessage(msg) {
    msg.body.innerHTML = mdToHtml(msg.text || '');
    if (!msg.text) msg.body.innerHTML = '<p class="muted">…</p>';
    scrollBottom();
  }

  function makeThinkingMessage(mid) {
    const body = h('div', { class: 'body' });
    const details = h('details', { class: 'thinking' }, [
      h('summary', {}, [h('span', { class: 'spark', text: '✳' }), 'düşünüyor']),
      body,
    ]);
    const node = h('div', { class: 'msg' }, [details]);
    return { role: 'thinking', mid, text: '', node, body, details };
  }

  function updateThinking(msg) {
    msg.body.textContent = msg.text;
    scrollBottom();
  }

  const TOOL_ICONS = {
    read: 'R',
    edit: 'E',
    delete: 'D',
    move: 'M',
    search: 'S',
    execute: '$',
    shell: '$',
    think: 'T',
    fetch: 'F',
    other: '•',
  };

  function toolKindLabel(kind) {
    return (
      {
        read: 'okuma',
        edit: 'düzenleme',
        delete: 'silme',
        move: 'taşıma',
        search: 'arama',
        execute: 'komut',
        think: 'düşünme',
        fetch: 'istek',
        other: 'araç',
      }[kind] || 'araç'
    );
  }

  function statusLabel(status) {
    return (
      {
        pending: 'bekliyor',
        in_progress: 'çalışıyor',
        completed: 'tamam',
        failed: 'hata',
      }[status] || status || ''
    );
  }

  function makeToolMessage(call) {
    const head = h('div', { class: 'tool-head' }, [
      h('span', { class: 't-icon', text: TOOL_ICONS[call.kind] || '•' }),
      h('span', { class: 't-title', text: call.title || toolKindLabel(call.kind) }),
      h('span', { class: 't-status st-collapse' }, [h('span', { class: 'st-dot' }), h('span', { class: 'st-text', text: statusLabel(call.status) })]),
      h('span', { class: 't-chev', html: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m6 3.5 4.5 4.5L6 12.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
    ]);
    const body = h('div', { class: 'tool-body' });
    const node = h('div', { class: 'msg' }, [h('div', { class: 'tool' }, [head, body])]);
    head.addEventListener('click', () => node.querySelector('.tool').classList.toggle('open'));
    return { role: 'tool', toolCallId: call.toolCallId, call: { ...call }, node, body, head };
  }

  function renderToolBody(msg) {
    const call = msg.call || {};
    msg.body.innerHTML = '';
    if (call.rawInput !== undefined && call.rawInput !== null && Object.keys(call.rawInput || {}).length) {
      msg.body.append(h('div', { class: 'io-label', text: 'girdi' }));
      msg.body.append(h('pre', { text: typeof call.rawInput === 'string' ? call.rawInput : JSON.stringify(call.rawInput, null, 2) }));
    }
    const blocks = call.content || [];
    for (const block of blocks) {
      if (block.type === 'diff') {
        msg.body.append(h('div', { class: 'io-label', text: `değişiklik · ${block.path || ''}` }));
        const diff = h('pre', { class: 'diff' });
        const oldLines = String(block.oldText || '').split('\n');
        const newLines = String(block.newText || '').split('\n');
        for (const line of oldLines.slice(0, 200)) diff.append(h('span', { class: 'del', text: `- ${line}\n` }));
        for (const line of newLines.slice(0, 200)) diff.append(h('span', { class: 'add', text: `+ ${line}\n` }));
        msg.body.append(diff);
      } else if (block.type === 'content' && block.content) {
        const inner = block.content;
        if (inner.type === 'text' && inner.text) {
          msg.body.append(h('div', { class: 'io-label', text: 'çıktı' }));
          msg.body.append(h('pre', { text: inner.text }));
        }
      }
    }
    if (!msg.body.childElementCount) {
      msg.body.append(h('div', { class: 'io-label', text: 'ayrıntı yok' }));
    }
  }

  function updateToolMessage(msg, update) {
    Object.assign(msg.call, update);
    if (update.rawInput !== undefined) msg.call.rawInput = update.rawInput;
    if (update.content !== undefined) msg.call.content = update.content;
    const title = msg.node.querySelector('.t-title');
    const status = msg.node.querySelector('.t-status');
    if (msg.call.title) title.textContent = msg.call.title;
    const st = msg.call.status || 'pending';
    status.classList.remove('st-completed', 'st-failed', 'st-running');
    if (st === 'completed') status.classList.add('st-completed');
    else if (st === 'failed') status.classList.add('st-failed');
    else if (st === 'in_progress' || st === 'pending') status.classList.add('st-running');
    status.querySelector('.st-text').textContent = statusLabel(st);
    if (st === 'failed') msg.node.querySelector('.tool').classList.add('open');
    renderToolBody(msg);
    scrollBottom();
  }

  function makePlanMessage(plan) {
    const node = h('div', { class: 'msg' }, [
      h('div', { class: 'plan' }, [h('h4', { text: 'plan' }), h('ul')]),
    ]);
    return { role: 'plan', plan, node };
  }

  function renderPlan(msg) {
    const list = msg.node.querySelector('ul');
    list.innerHTML = '';
    for (const entry of msg.plan.entries || []) {
      const mark = { completed: '✓', in_progress: '▸', pending: '·' }[entry.status] || '·';
      list.append(h('li', {}, [h('span', { class: 'pi', text: mark }), h('span', { text: entry.content })]));
    }
  }

  function addErrorMessage(sessionId, message) {
    const s = state.sessionsById.get(sessionId);
    const text = typeof message === 'string' ? message : JSON.stringify(message);
    const node = h('div', { class: 'msg' }, [h('div', { class: 'err', text: text || 'bilinmeyen hata' })]);
    if (s) s.messages.push({ role: 'error', node });
    if (state.currentId === sessionId) {
      const root = ensureThread();
      root.append(node);
      scrollBottom(true);
    }
  }

  function addNotice(sessionId, text) {
    const s = state.sessionsById.get(sessionId);
    const node = h('div', { class: 'msg' }, [h('div', { class: 'notice', text })]);
    if (s) s.messages.push({ role: 'notice', node });
    if (state.currentId === sessionId) {
      const root = ensureThread();
      root.append(node);
      scrollBottom();
    }
  }

  /* ------------------------------------------------------------------ */
  /* permission prompts                                                  */
  /* ------------------------------------------------------------------ */

  function handlePermission(requestId, params) {
    const sessionId = params.sessionId;
    state.pendingPermissions.set(String(requestId), params);
    if (state.currentId !== sessionId) {
      toast('Bir araç izin bekliyor — sohbete dönün.');
      return;
    }
    renderPermissionCard(requestId, params);
  }

  const PERMISSION_LABELS = {
    allow_once: 'İzin ver',
    allow_always: 'Her zaman izin ver',
    reject_once: 'Reddet',
    reject_always: 'Her zaman reddet',
  };

  function permissionLabel(option) {
    const key = option.kind || option.optionId;
    return PERMISSION_LABELS[key] || option.name || option.optionId;
  }

  function renderPermissionCard(requestId, params) {
    const root = ensureThread();
    const tool = params.toolCall || {};
    const title = tool.title || toolKindLabel(tool.kind);
    const desc = tool.rawInput ? JSON.stringify(tool.rawInput, null, 2) : 'goose bu aracı çalıştırmak için izin istiyor.';
    const actions = h('div', { class: 'p-actions' });
    const card = h('div', { class: 'permission', dataset: { request: String(requestId) } }, [
      h('div', { class: 'p-title', text: `İzin gerekiyor: ${title}` }),
      h('div', { class: 'p-desc', text: desc.length > 400 ? desc.slice(0, 400) + '…' : desc }),
      actions,
    ]);
    for (const option of params.options || []) {
      const isReject = String(option.kind || '').startsWith('reject');
      const btn = h('button', {
        class: `btn small ${isReject ? 'danger' : 'primary'}`,
        text: permissionLabel(option),
        onclick: async () => {
          actions.querySelectorAll('button').forEach((b) => (b.disabled = true));
          resolvePermissionCard(requestId, permissionLabel(option));
          try {
            await api('/api/permission', { method: 'POST', body: { requestId, optionId: option.optionId } });
          } catch (err) {
            toast(err.message, 'bad');
          }
        },
      });
      actions.append(btn);
    }
    const node = h('div', { class: 'msg' }, [card]);
    root.append(node);
    scrollBottom(true);
  }

  function resolvePermissionCard(requestId, label) {
    state.pendingPermissions.delete(String(requestId));
    const card = document.querySelector(`.permission[data-request="${requestId}"]`);
    if (!card) return;
    const wrapper = card.closest('.msg') || card;
    const title = (card.querySelector('.p-title')?.textContent || '').replace('İzin gerekiyor: ', '');
    wrapper.innerHTML = '';
    wrapper.append(
      h('div', { class: 'notice' }, [
        h('span', { text: `${label || 'yanıtlandı'} · ` }),
        h('span', { style: 'font-family:var(--mono);font-size:11.5px', text: title }),
      ])
    );
  }

  /* ------------------------------------------------------------------ */
  /* ACP updates                                                         */
  /* ------------------------------------------------------------------ */

  function handleUpdate(params) {
    const sessionId = params.sessionId;
    if (!sessionId) return;
    const update = params.update || {};
    const session = ensureSession(sessionId, {});
    const current = state.currentId === sessionId;

    switch (update.sessionUpdate) {
      case 'user_message_chunk': {
        if (!session.replaying) break;
        const text = update.content?.text || '';
        const last = session.messages[session.messages.length - 1];
        if (last && last.role === 'user' && last.open) {
          last.text += text;
          const bubble = last.node.querySelector('.bubble');
          if (bubble) bubble.firstChild ? (bubble.firstChild.textContent = last.text) : bubble.append(document.createTextNode(last.text));
        } else {
          const msg = makeUserMessage(text);
          msg.open = true;
          addMessage(session, msg);
        }
        break;
      }
      case 'agent_message_chunk': {
        const text = update.content?.text || '';
        if (!text) break;
        const mid = update.messageId || null;
        let msg = mid ? session.messages.find((m) => m.role === 'assistant' && m.mid === mid) : null;
        if (!msg) {
          const last = session.messages[session.messages.length - 1];
          if (!mid && last && last.role === 'assistant' && last.streaming) msg = last;
        }
        if (!msg) {
          msg = makeAssistantMessage(mid);
          msg.streaming = true;
          addMessage(session, msg);
        }
        session.messages.forEach((m) => {
          if (m.role === 'user') m.open = false;
          if (m.role === 'assistant' && m !== msg) m.streaming = false;
        });
        msg.text += text;
        updateAssistantMessage(msg);
        break;
      }
      case 'agent_thought_chunk': {
        const text = update.content?.text || '';
        if (!text) break;
        const mid = update.messageId || 'thinking';
        let msg = session.messages.find((m) => m.role === 'thinking' && m.mid === mid);
        if (!msg) {
          msg = makeThinkingMessage(mid);
          addMessage(session, msg);
        }
        msg.text += text;
        updateThinking(msg);
        break;
      }
      case 'tool_call': {
        const existing = session.messages.find((m) => m.role === 'tool' && m.toolCallId === update.toolCallId);
        if (existing) {
          updateToolMessage(existing, update);
        } else {
          const msg = makeToolMessage(update);
          addMessage(session, msg);
          renderToolBody(msg);
        }
        break;
      }
      case 'tool_call_update': {
        const msg = session.messages.find((m) => m.role === 'tool' && m.toolCallId === update.toolCallId);
        if (msg) updateToolMessage(msg, update);
        break;
      }
      case 'plan': {
        let msg = session.messages.find((m) => m.role === 'plan');
        if (!msg) {
          msg = makePlanMessage(update);
          addMessage(session, msg);
        } else {
          msg.plan = update;
        }
        renderPlan(msg);
        break;
      }
      case 'usage_update': {
        session.usage = { used: update.used, size: update.size };
        if (current) renderUsage();
        break;
      }
      case 'current_mode_update': {
        session.modes = { ...(session.modes || { availableModes: [] }), currentModeId: update.currentModeId };
        if (current) renderHeader();
        break;
      }
      case 'config_option_update': {
        if (update.configOptions) session.configOptions = update.configOptions;
        if (current) renderHeader();
        break;
      }
      case 'session_info_update': {
        const info = update.sessionInfo || update;
        if (info && info.title) {
          session.title = info.title;
          if (current) renderHeader();
        }
        break;
      }
      case 'compaction_update':
      case 'compaction_summary_chunk': {
        const key = update.compactionId || update.id || 'ctx';
        const compactKey = `compact:${key}`;
        if (!session.messages.some((m) => m.key === compactKey)) {
          const node = h('div', { class: 'msg' }, [
            h('div', { class: 'notice', text: 'Bağlam özetlendi — goose kaldığı yerden devam ediyor.' }),
          ]);
          const m = { role: 'notice', key: compactKey, node };
          session.messages.push(m);
          if (state.currentId === session.id) {
            ensureThread().append(node);
            scrollBottom();
          }
        }
        break;
      }
      case 'available_commands_update':
        session.commands = update.availableCommands || [];
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* chat actions                                                        */
  /* ------------------------------------------------------------------ */

  function newChat() {
    state.currentId = null;
    history.replaceState(null, '', location.pathname);
    renderEmpty();
    renderHeader();
    renderSessionList();
    renderComposerState();
    $('#input').focus();
  }

  async function openSession(sessionId, cwd) {
    if (!sessionId) return;
    if (state.currentId === sessionId) {
      $('#settings').classList.add('hidden');
      state.settingsOpen = false;
      return;
    }
    state.currentId = sessionId;
    history.replaceState(null, '', `#/s/${sessionId}`);
    const listed = state.sessions.find((x) => x.sessionId === sessionId) || {};
    const session = ensureSession(sessionId, { cwd: cwd || listed.cwd || state.app?.cwd, title: listed.title || 'Sohbet' });
    session.messages = [];
    session.replaying = true;
    session.loaded = false;
    clearThread();
    const loadingNode = h('div', { class: 'notice', text: 'sohbet yükleniyor…' });
    transcript().append(h('div', { class: 'thread' }, [loadingNode]));
    renderHeader();
    renderSessionList();
    renderComposerState();
    $('#settings').classList.add('hidden');
    state.settingsOpen = false;
    if (window.innerWidth <= 860) $('.sidebar').classList.remove('open');
    try {
      const out = await api(`/api/sessions/${encodeURIComponent(sessionId)}/load`, {
        method: 'POST',
        body: { cwd: session.cwd },
      });
      session.modes = out.modes || session.modes;
      session.configOptions = out.configOptions || session.configOptions;
      session.loaded = true;
      session.replaying = false;
      loadingNode.remove();
      if (!session.messages.length) {
        clearThread();
        transcript().append(h('div', { class: 'thread' }, [h('div', { class: 'notice placeholder-note', text: 'Bu sohbette henüz mesaj yok.' })]));
      }
      renderHeader();
      renderHeader();
      for (const [requestId, params] of state.pendingPermissions.entries()) {
        if (params.sessionId === sessionId) renderPermissionCard(requestId, params);
      }
      scrollBottom(true);
      renderComposerState();
    } catch (err) {
      session.replaying = false;
      addErrorMessage(sessionId, `Sohbet yüklenemedi: ${err.message}`);
    }
  }

  async function createSession() {
    const out = await api('/api/sessions', { method: 'POST', body: { cwd: state.app?.cwd, mode: state.settingsMode } });
    const session = ensureSession(out.sessionId, { cwd: out.cwd, modes: out.modes, configOptions: out.configOptions });
    session.loaded = true;
    state.currentId = out.sessionId;
    history.replaceState(null, '', `#/s/${out.sessionId}`);
    clearThread();
    transcript().append(h('div', { class: 'thread' }));
    renderHeader();
    renderSessionList();
    refreshSessions();
    return session;
  }

  async function sendMessage() {
    const input = $('#input');
    const text = input.value.trim();
    if (!text) return;
    if (state.currentId && state.busy.has(state.currentId)) {
      toast('goose hâlâ çalışıyor; önce durdurun.', 'bad');
      return;
    }
    const attachments = state.attachments.slice();
    input.value = '';
    autosize();
    hideCommandPopup();
    setComposerBusy(true);

    let session = currentSession();
    try {
      if (!session) session = await createSession();
    } catch (err) {
      setComposerBusy(false);
      addErrorMessage(state.currentId, `Sohbet oluşturulamadı: ${err.message}`);
      return;
    }

    if (transcript().querySelector('.empty')) clearThread();
    ensureThread();
    addMessage(session, makeUserMessage(text, attachments));
    session.messages.forEach((m) => (m.open = false));
    state.attachments = [];
    renderAttachments();
    scrollBottom(true);

    try {
      await api(`/api/sessions/${encodeURIComponent(session.id)}/message`, {
        method: 'POST',
        body: { text, attachments },
      });
    } catch (err) {
      setComposerBusy(false);
      addErrorMessage(session.id, `Gönderilemedi: ${err.message}`);
    }
  }

  function setComposerBusy(busy) {
    const running = busy || (state.currentId && state.busy.has(state.currentId));
    $('#btn-send').disabled = !!running;
    $('#btn-stop').classList.toggle('hidden', !running);
  }

  function renderComposerState() {
    const s = currentSession();
    setComposerBusy(false);
    $('#btn-compact').classList.toggle('hidden', !s || (s && state.busy.has(s.id)));
    const providerId = currentProviderId(s);
    const hint = $('#composer-hint');
    if (!state.connected) {
      hint.textContent = 'goose bağlantısı yok — ACP sunucusu başlatılıyor olabilir.';
    } else if (!providerId) {
      hint.textContent = 'Sağlayıcı seçilmemiş. Ayarlar → Sağlayıcı ve model bölümünden seçin.';
    } else {
      hint.textContent = '';
    }
  }

  function autosize() {
    const input = $('#input');
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 220) + 'px';
  }

  /* ------------------------------------------------------------------ */
  /* settings                                                            */
  /* ------------------------------------------------------------------ */

  const SETTINGS_TABS = [
    { id: 'general', label: 'Genel' },
    { id: 'model', label: 'Model ve bağlam' },
    { id: 'extensions', label: 'Uzantılar ve MCP' },
    { id: 'agents', label: 'Ajanlar' },
    { id: 'memory', label: 'Bellek' },
    { id: 'permissions', label: 'Araç izinleri' },
    { id: 'prompts', label: 'Komutlar ve promptlar' },
    { id: 'connection', label: 'Bağlantı' },
    { id: 'about', label: 'Hakkında' },
  ];

  const settingsCache = { extensions: null, tools: null, prompts: null, commands: null, preferences: null };

  function settingsCard(title, desc, children, actions) {
    return h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('div', {}, [h('h2', { text: title }), desc ? h('p', { class: 'card-desc', text: desc }) : null]),
        actions ? h('div', { class: 'card-actions' }, [].concat(actions)) : null,
      ]),
      ...[].concat(children || []),
    ]);
  }

  function renderSettingsTabs() {
    const nav = $('#settings-tabs');
    nav.innerHTML = '';
    for (const tab of SETTINGS_TABS) {
      nav.append(
        h('button', {
          class: `tab-btn${state.settingsTab === tab.id ? ' active' : ''}`,
          text: tab.label,
          onclick: async () => {
            state.settingsTab = tab.id;
            renderSettingsTabs();
            $('#settings-body').innerHTML = '';
            $('#settings-body').append(h('div', { class: 'card' }, [h('div', { class: 'muted', text: 'Yükleniyor…' })]));
            await loadTabData(tab.id);
            renderSettingsBody();
          },
        })
      );
    }
  }

  async function loadTabData(tab) {
    try {
      if (tab === 'extensions') {
        const [ext, catalog] = await Promise.all([api('/api/extensions'), api('/api/mcp/catalog')]);
        settingsCache.extensions = ext;
        state.mcpCatalog = catalog;
      }
      if (tab === 'general') {
        try {
          state.secrets = (await api('/api/secrets')).secrets || [];
        } catch {
          state.secrets = [];
        }
        try {
          const d = await api('/api/models/discover');
          state.modelExtras = d.extras || state.modelExtras;
        } catch {
          /* ignore */
        }
      }
      if (tab === 'agents') state.agents = (await api('/api/agents')).agents || [];
      if (tab === 'memory') {
        state.memory = await api('/api/memory');
        state.memoryStatus = await api('/api/memory/status');
      }
      if (tab === 'permissions') settingsCache.tools = await api('/api/tools');
      if (tab === 'prompts') {
        const [prompts, commands] = await Promise.all([api('/api/prompts'), api('/api/commands')]);
        settingsCache.prompts = prompts;
        settingsCache.commands = commands;
      }
      if (tab === 'model') settingsCache.preferences = await api('/api/preferences');
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  function openSettings(tab) {
    state.settingsOpen = true;
    state.settingsTab = tab || state.settingsTab || 'general';
    history.replaceState(null, '', '#/ayarlar');
    $('#settings').classList.remove('hidden');
    renderSettingsTabs();
    $('#settings-body').innerHTML = '';
    $('#settings-body').append(h('div', { class: 'card' }, [h('div', { class: 'muted', text: 'Yükleniyor…' })]));
    Promise.allSettled([
      loadProviders(),
      api('/api/state').then((s) => {
        state.app = s.app;
        state.defaults = s.defaults || state.defaults;
        state.settingsMode = s.app?.mode || state.settingsMode;
        state.settingsCwd = s.app?.cwd || state.settingsCwd;
      }),
    ])
      .then(() => loadTabData(state.settingsTab))
      .then(() => {
        renderSettingsTabs();
        renderSettingsBody();
      });
  }

  function closeSettings() {
    state.settingsOpen = false;
    $('#settings').classList.add('hidden');
    history.replaceState(null, '', state.currentId ? `#/s/${state.currentId}` : location.pathname);
    refreshSessions();
  }

  function renderSettingsBody() {
    const body = $('#settings-body');
    body.innerHTML = '';
    switch (state.settingsTab) {
      case 'general':
        body.append(...renderGeneralTab());
        break;
      case 'model':
        body.append(...renderModelTab());
        break;
      case 'extensions':
        body.append(...renderExtensionsTab());
        break;
      case 'agents':
        body.append(...renderAgentsTab());
        break;
      case 'memory':
        body.append(...renderMemoryTab());
        break;
      case 'permissions':
        body.append(...renderPermissionsTab());
        break;
      case 'prompts':
        body.append(...renderPromptsTab());
        break;
      case 'connection':
        body.append(...renderConnectionTab());
        break;
      case 'about':
        body.append(...renderAboutTab());
        break;
      default:
        break;
    }
  }

  function renderGeneralTab() {
    const defaultProviderId = state.defaults.providerId || '';
    const defaultModelId = state.defaults.modelId || '';
    const provider = providerEntry(defaultProviderId);

    const providerSelect = h(
      'select',
      { id: 'set-provider' },
      [
        h('option', { value: '', text: '— sağlayıcı seçin —' }),
        ...state.providers
          .slice()
          .sort((a, b) => Number(b.available) - Number(a.available) || a.providerName.localeCompare(b.providerName))
          .map((p) =>
            h('option', {
              value: p.providerId,
              text: `${p.providerName}${p.available ? '' : ' (yapılandırılmadı)'}`,
              selected: p.providerId === defaultProviderId,
            })
          ),
      ]
    );
    const modelRow = h('div', { class: 'row', id: 'set-model-row' });
    fillModelRow(modelRow, provider, defaultModelId);
    providerSelect.addEventListener('change', () => fillModelRow(modelRow, providerEntry(providerSelect.value), ''));

    const statusBadge = provider
      ? h('span', { class: `badge ${provider.available ? 'ok' : 'warn'}`, text: provider.available ? 'hazır' : 'anahtar/kurulum gerekli' })
      : h('span', { class: 'badge', text: 'seçilmedi' });

    const saveDefaults = h('button', {
      class: 'btn primary small',
      text: 'Varsayılan olarak kaydet',
      onclick: async (event) => {
        const providerId = providerSelect.value;
        const modelInput = modelRow.querySelector('input');
        const modelId = modelInput ? modelInput.value.trim() : '';
        if (!providerId) {
          toast('Önce bir sağlayıcı seçin.', 'bad');
          return;
        }
        event.target.disabled = true;
        try {
          const out = await api('/api/defaults', { method: 'PUT', body: { providerId, modelId: modelId || null } });
          state.defaults = out;
          toast('Varsayılan sağlayıcı ve model kaydedildi.', 'ok');
          const s = currentSession();
          if (s) {
            await api(`/api/sessions/${encodeURIComponent(s.id)}/config`, { method: 'POST', body: { configId: 'provider', value: providerId } }).catch(() => {});
            if (modelId) {
              await api(`/api/sessions/${encodeURIComponent(s.id)}/config`, { method: 'POST', body: { configId: 'model', value: modelId } }).catch(() => {});
            }
          }
          renderHeader();
          renderSettingsBody();
        } catch (err) {
          toast(err.message, 'bad');
        } finally {
          event.target.disabled = false;
        }
      },
    });

    const refreshBtn = h('button', {
      class: 'btn small',
      text: 'Modelleri yenile',
      onclick: async (event) => {
        const providerId = providerSelect.value;
        event.target.disabled = true;
        event.target.textContent = 'Yenileniyor…';
        try {
          const out = await api('/api/providers/refresh', { method: 'POST', body: { providerIds: providerId ? [providerId] : [] } });
          state.providers = out.entries || state.providers;
          toast('Sağlayıcı model listesi güncellendi.', 'ok');
          renderSettingsBody();
        } catch (err) {
          toast(err.message, 'bad');
        } finally {
          event.target.disabled = false;
          event.target.textContent = 'Modelleri yenile';
        }
      },
    });

    const providerCard = settingsCard(
      'Sağlayıcı ve model',
      'goose yeni sohbetlerde bu sağlayıcı ve modeli kullanır. Model alanına listede olmayan bir kimlik de yazabilirsiniz.',
      [
        h('div', { class: 'field' }, [h('label', { text: 'Sağlayıcı' }), providerSelect]),
        h('div', { class: 'field' }, [h('label', { text: 'Model' }), modelRow]),
        h('div', { class: 'card-actions' }, [saveDefaults, refreshBtn]),
      ],
      statusBadge
    );

    const KNOWN_KEYS = [
      'ANTHROPIC_API_KEY',
      'OPENAI_API_KEY',
      'GROQ_API_KEY',
      'OPENROUTER_API_KEY',
      'GEMINI_API_KEY',
      'DEEPSEEK_API_KEY',
      'MISTRAL_API_KEY',
    ];
    const keyNameInput = h('input', { type: 'text', placeholder: 'ANAHTAR_ADI (ör. GROQ_API_KEY)', list: 'known-secret-keys' });
    const keyValueInput = h('input', { type: 'password', placeholder: 'değer', autocomplete: 'off' });
    const keyDatalist = h('datalist', { id: 'known-secret-keys' }, KNOWN_KEYS.map((k) => h('option', { value: k })));
    const saveKey = h('button', {
      class: 'btn primary small',
      text: 'API anahtarını kaydet',
      onclick: async () => {
        const name = keyNameInput.value.trim();
        if (!name || !keyValueInput.value) {
          toast('Anahtar adı ve değeri gerekli.', 'bad');
          return;
        }
        try {
          await api('/api/secrets', { method: 'PUT', body: { key: name, value: keyValueInput.value } });
          keyValueInput.value = '';
          toast(`${name} kaydedildi.`, 'ok');
          state.secrets = (await api('/api/secrets')).secrets || [];
          await loadProviders();
          renderSettingsBody();
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    });
    const quickKeys = h('div', { class: 'provider-pill' }, KNOWN_KEYS.map((k) =>
      h('button', {
        class: 'pp',
        text: k,
        onclick: () => { keyNameInput.value = k; keyValueInput.focus(); },
      })
    ));

    const secretRows = (state.secrets || []).map((secret) =>
      h('div', { class: 'row-item' }, [
        h('div', { class: 'ri-main' }, [
          h('div', { class: 'ri-title' }, [
            h('span', { style: 'font-family:var(--mono);font-size:12px', text: secret.name || secret.id }),
            secret.hasSecret ? h('span', { class: 'badge ok', text: 'kayıtlı' }) : h('span', { class: 'badge warn', text: 'eksik' }),
          ]),
          h('div', { class: 'ri-desc', text: secret.providerDisplayName || secret.provider || '' }),
        ]),
        secret.canDelete
          ? h('button', {
              class: 'btn small subtle',
              text: 'sil',
              onclick: async () => {
                if (!confirm(`${secret.name} silinsin mi?`)) return;
                try {
                  await api(`/api/secrets/${encodeURIComponent(secret.id)}`, { method: 'DELETE' });
                  state.secrets = (await api('/api/secrets')).secrets || [];
                  toast('Anahtar silindi.', 'ok');
                  renderSettingsBody();
                } catch (err) {
                  toast(err.message, 'bad');
                }
              },
            })
          : null,
      ])
    );

    const secretCard = settingsCard(
      'API anahtarları',
      'Bulut sağlayıcıların anahtarlarını goose gizli deposuna ekleyin. Ad olarak sağlayıcının beklediği ortam değişkenini kullanın (ör. ANTHROPIC_API_KEY).',
      [
        h('div', { class: 'field' }, [
          h('label', { text: 'Yeni / güncelle' }),
          h('div', { class: 'row' }, [keyNameInput, keyValueInput, saveKey]),
          keyDatalist,
        ]),
        quickKeys,
        h('div', { class: 'subhead', text: 'Kayıtlı anahtarlar' }),
        h('div', { class: 'list' }, secretRows.length ? secretRows : [h('div', { class: 'hint muted', text: 'Henüz anahtar yok.' })]),
      ]
    );

    const newName = h('input', { type: 'text', placeholder: 'Sağlayıcı adı (ör. Groq)' });
    const newEngine = h('select', {}, [
      h('option', { value: 'openai', text: 'openai uyumlu' }),
      h('option', { value: 'anthropic', text: 'anthropic uyumlu' }),
      h('option', { value: 'ollama', text: 'ollama uyumlu' }),
    ]);
    const newUrl = h('input', { type: 'text', placeholder: 'https://api.groq.com/openai/v1' });
    const newKey = h('input', { type: 'password', placeholder: 'API anahtarı (opsiyonel)', autocomplete: 'off' });
    const newModels = h('input', { type: 'text', placeholder: 'modeller, virgülle (ör. llama-3.3-70b-versatile)' });
    const createProvider = h('button', {
      class: 'btn primary small',
      text: 'Sağlayıcı oluştur',
      onclick: async () => {
        if (!newName.value.trim() || !newUrl.value.trim()) {
          toast('Sağlayıcı adı ve API adresi gerekli.', 'bad');
          return;
        }
        try {
          const out = await api('/api/providers/custom', {
            method: 'POST',
            body: {
              displayName: newName.value.trim(),
              engine: newEngine.value,
              apiUrl: newUrl.value.trim(),
              apiKey: newKey.value || undefined,
              models: newModels.value,
            },
          });
          toast(`Sağlayıcı oluşturuldu: ${out.providerId}`, 'ok');
          state.providers = out.entries && out.entries.length ? out.entries : state.providers;
          await loadProviders();
          state.secrets = (await api('/api/secrets')).secrets || [];
          renderSettingsBody();
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    });

    const providerAddCard = settingsCard(
      'Sağlayıcı ekle (API)',
      'Yeni bir bulut sağlayıcıyı OpenAI/Anthropic uyumlu uç noktası ve anahtarıyla tanımlayın; model listesi hemen seçicide görünür.',
      [
        h('div', { class: 'grid-2' }, [
          h('div', { class: 'field' }, [h('label', { text: 'Ad' }), newName]),
          h('div', { class: 'field' }, [h('label', { text: 'Motor' }), newEngine]),
        ]),
        h('div', { class: 'field' }, [h('label', { text: 'API adresi' }), newUrl]),
        h('div', { class: 'grid-2' }, [
          h('div', { class: 'field' }, [h('label', { text: 'API anahtarı' }), newKey]),
          h('div', { class: 'field' }, [h('label', { text: 'Modeller' }), newModels]),
        ]),
        h('div', { class: 'card-actions' }, [createProvider]),
      ]
    );

    const cwdInput = h('input', { type: 'text', value: state.settingsCwd || '', placeholder: '/bir/dizin' });
    const saveWorkspace = h('button', {
      class: 'btn small primary',
      text: 'Kaydet',
      onclick: async () => {
        try {
          const out = await api('/api/settings', { method: 'PUT', body: { cwd: cwdInput.value } });
          state.app = { ...(state.app || {}), cwd: out.cwd };
          state.settingsCwd = out.cwd;
          toast('Çalışma dizini kaydedildi.', 'ok');
          renderHeader();
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    });
    const workspaceCard = settingsCard('Çalışma alanı', 'Yeni sohbetler bu dizinde başlar.', [
      h('div', { class: 'field' }, [h('label', { text: 'Çalışma dizini' }), cwdInput]),
      h('div', { class: 'card-actions' }, [saveWorkspace]),
    ]);

    const langSelect = h('select', {}, [
      h('option', { value: 'tr', text: 'Türkçe' }),
      h('option', { value: 'en', text: 'English' }),
    ]);
    langSelect.setAttribute('data-lang-select', '');
    langSelect.value = window.GooseI18n ? window.GooseI18n.getLang() : 'tr';
    langSelect.addEventListener('change', () => {
      if (window.GooseI18n) window.GooseI18n.setLang(langSelect.value);
    });
    const languageCard = settingsCard(
      'Arayüz dili / Interface language',
      'Dil değişikliği anında uygulanır ve bu tarayıcıda saklanır.',
      [h('div', { class: 'field' }, [h('label', { text: 'Dil' }), langSelect])]
    );

    return [languageCard, providerCard, secretCard, providerAddCard, workspaceCard];
  }

  function prefValue(key) {
    const entry = (settingsCache.preferences?.values || []).find((v) => v.key === key);
    return entry ? entry.value : null;
  }

  async function savePref(key, value) {
    try {
      await api('/api/preferences', { method: 'PUT', body: { key, value } });
      settingsCache.preferences = await api('/api/preferences');
      toast('Tercih kaydedildi.', 'ok');
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  function renderModelTab() {
    const effort = prefValue('gooseThinkingEffort') || 'off';
    const thresholdRaw = prefValue('autoCompactThreshold');
    const threshold = typeof thresholdRaw === 'number' ? thresholdRaw : 1;
    const autoOn = threshold < 1;

    const effortSelect = h(
      'select',
      {
        onchange: (event) => savePref('gooseThinkingEffort', event.target.value),
      },
      ['off', 'low', 'medium', 'high', 'max'].map((v) =>
        h('option', {
          value: v,
          text: { off: 'kapalı', low: 'düşük', medium: 'orta', high: 'yüksek', max: 'maksimum' }[v],
          selected: effort === v,
        })
      )
    );

    const slider = h('input', { type: 'range', min: '50', max: '95', step: '5', value: String(Math.round((autoOn ? threshold : 0.8) * 100)) });
    const sliderVal = h('span', { class: 'val', text: `${Math.round((autoOn ? threshold : 0.8) * 100)}%` });
    slider.addEventListener('input', () => {
      sliderVal.textContent = `${slider.value}%`;
    });
    const toggle = h('input', { type: 'checkbox', checked: autoOn });
    const switchEl = h('label', { class: 'switch' }, [toggle, h('span', { class: 'track' })]);
    toggle.addEventListener('change', async () => {
      await savePref('autoCompactThreshold', toggle.checked ? Number(slider.value) / 100 : 1);
      renderSettingsBody();
    });

    const saveThreshold = h('button', {
      class: 'btn small',
      text: 'Eşiği kaydet',
      onclick: async () => {
        await savePref('autoCompactThreshold', toggle.checked ? Number(slider.value) / 100 : 1);
        renderSettingsBody();
      },
    });

    const s = currentSession();
    const used = s?.usage?.used || 0;
    const size = s?.usage?.size || 0;
    const pct = size ? Math.round((used / size) * 100) : 0;
    const compactBtn = h('button', {
      class: 'btn small',
      text: 'Bağlamı şimdi özetle',
      onclick: async () => {
        if (!s) {
          toast('Önce bir sohbet açın.', 'bad');
          return;
        }
        try {
          await api(`/api/sessions/${encodeURIComponent(s.id)}/compact`, { method: 'POST' });
          toast('Özetleme başlatıldı.', 'ok');
          closeSettings();
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    });

    const usageText = s
      ? `Aktif sohbet: ${used.toLocaleString('tr-TR')} / ${size ? size.toLocaleString('tr-TR') : '?'} token (%${pct})`
      : 'Aktif sohbet yok.';

    const modeSelect = h(
      'select',
      {
        onchange: async (event) => {
          state.settingsMode = event.target.value;
          await api('/api/settings', { method: 'PUT', body: { mode: event.target.value } }).catch(() => {});
          const cs = currentSession();
          if (cs) {
            await api(`/api/sessions/${encodeURIComponent(cs.id)}/config`, {
              method: 'POST',
              body: { configId: 'mode', value: event.target.value },
            }).catch(() => {});
          }
          renderHeader();
          toast(`Varsayılan onay modu: ${event.target.value}`, 'ok');
        },
      },
      ['auto', 'approve', 'smart_approve'].map((m) =>
        h('option', {
          value: m,
          text: { auto: 'auto — araçları otomatik onayla', approve: 'approve — her araç için sor', smart_approve: 'smart_approve — yalnızca hassas araçlar için sor' }[m],
          selected: (state.settingsMode || 'auto') === m,
        })
      )
    );

    const behaviorCard = settingsCard('Araç onayı', 'Varsayılan onay modu: yeni sohbetler ve mevcut sohbet bu modu kullanır.', [
      h('div', { class: 'field' }, [h('label', { text: 'Onay modu' }), modeSelect]),
    ]);

    const thinkingCard = settingsCard(
      'Düşünme yoğunluğu',
      'Destekleyen modellerde akıl yürütme bütçesini belirler (off → max). Model desteklemiyorsa yok sayılır.',
      [h('div', { class: 'field' }, [h('label', { text: 'gooseThinkingEffort' }), effortSelect])]
    );

    const compactCard = settingsCard(
      'Bağlam dolunca özetle ve devam et',
      'Eşik aşıldığında goose konuşmayı otomatik özetler, özeti bağlama koyar ve çalışmaya kaldığı yerden devam eder; tur kesilmez. "Kapalı" seçilirse yalnızca elle özetlenir.',
      [
        h('div', { class: 'field' }, [
          h('div', { style: 'display:flex;align-items:center;gap:10px' }, [
            switchEl,
            h('span', { style: 'font-size:12.5px;color:var(--ink-muted)', text: autoOn ? 'otomatik özetleme açık' : 'kapalı' }),
          ]),
        ]),
        h('div', { class: 'field' }, [h('label', { text: 'Özetleme eşiği (bağlamın yüzdesi)' }), h('div', { class: 'slider-row' }, [slider, sliderVal])]),
        h('div', { class: 'field' }, [h('div', { class: 'hint', text: usageText })]),
        h('div', { class: 'card-actions' }, [saveThreshold, compactBtn]),
      ]
    );

    const selfCheckToggle = h('input', { type: 'checkbox', checked: !!state.selfCheck });
    selfCheckToggle.addEventListener('change', async () => {
      try {
        const out = await api('/api/settings', { method: 'PUT', body: { selfCheck: selfCheckToggle.checked } });
        state.selfCheck = out.selfCheck;
        toast(`Öz-denetim ${out.selfCheck ? 'açık' : 'kapalı'}`, 'ok');
      } catch (err) {
        selfCheckToggle.checked = !selfCheckToggle.checked;
        toast(err.message, 'bad');
      }
    });
    const selfCheckCard = settingsCard(
      'Test-time compute / öz-denetim',
      'Açıkken her mesaja “yanıtı vermeden önce çözümünü doğrula” talimatı eklenir (self-verification). Küçük modellerde doğruluk artırır, tur süresini uzatır. Düşünme yoğunluğu yüksek + öz-denetim, zor görevlerde en iyi sonucu verir.',
      [h('div', { class: 'field' }, [
        h('div', { style: 'display:flex;align-items:center;gap:10px' }, [
          h('label', { class: 'switch' }, [selfCheckToggle, h('span', { class: 'track' })]),
          h('span', { style: 'font-size:12.5px;color:var(--ink-muted)', text: state.selfCheck ? 'öz-denetim açık' : 'kapalı' }),
        ]),
      ])]
    );

    const explain = settingsCard('Bağlam yönetimi nasıl çalışır?', null, [
      h('div', { class: 'hint', html: [
        '<b>Otomatik:</b> eşik aşıldığında goose konuşmayı özetler ve aynı tur içinde devam eder (parametre: <code>GOOSE_AUTO_COMPACT_THRESHOLD</code>).',
        '<b>Elle:</b> yazı alanının altındaki “bağlamı özetle” düğmesi veya <code>/compact</code> komutu.',
        '<b>İzleme:</b> sağ alttaki sayaç bağlam kullanımını gösterir; % eşiği geçince tur otomatik özetlenir.',
      ].join('<br>') }),
    ]);

    return [behaviorCard, thinkingCard, selfCheckCard, compactCard, explain];
  }

  function renderExtensionsTab() {
    const data = settingsCache.extensions;
    if (!data) {
      return [
        settingsCard('Uzantılar', 'Yüklenemedi.', [
          h('div', { class: 'hint muted', text: 'goose ACP bağlantısı kurulamadı.' }),
          h('button', { class: 'btn small', text: 'Yeniden dene', onclick: async () => { await loadTabData('extensions'); renderSettingsBody(); } }),
        ]),
      ];
    }
    const rows = (data.extensions || []).map((entry) => {
      const ext = entry.extension || {};
      const name = ext.display_name || ext.displayName || ext.name || 'uzantı';
      const type = ext.type || 'bilinmiyor';
      const target = ext.server ? ext.server.url || [ext.server.command, ...(ext.server.args || [])].join(' ') : ext.name || '';
      const toggle = h('input', { type: 'checkbox', checked: !!entry.enabled });
      toggle.addEventListener('change', async () => {
        try {
          await api('/api/extensions/enabled', { method: 'POST', body: { configKey: entry.configKey, enabled: toggle.checked } });
          toast(`${name}: ${toggle.checked ? 'etkin' : 'devre dışı'}`, 'ok');
        } catch (err) {
          toggle.checked = !toggle.checked;
          toast(err.message, 'bad');
        }
      });
      const remove = h('button', {
        class: 'btn small subtle',
        text: 'kaldır',
        onclick: () => {
          if (!confirm(`${name} uzantısı kaldırılsın mı?`)) return;
          api(`/api/extensions/${encodeURIComponent(entry.configKey)}`, { method: 'DELETE' })
            .then(async () => {
              await loadTabData('extensions');
              renderSettingsBody();
              toast('Uzantı kaldırıldı.', 'ok');
            })
            .catch((err) => toast(err.message, 'bad'));
        },
      });
      return h('div', { class: 'row-item' }, [
        h('label', { class: 'switch' }, [toggle, h('span', { class: 'track' })]),
        h('div', { class: 'ri-main' }, [
          h('div', { class: 'ri-title' }, [name, h('span', { class: 'badge', text: type })]),
          h('div', { class: 'ri-desc', title: target, text: ext.description || target || '' }),
        ]),
        remove,
      ]);
    });

    const kind = h('select', {}, [
      h('option', { value: 'stdio', text: 'stdio (komut)' }),
      h('option', { value: 'http', text: 'HTTP (url)' }),
    ]);
    const nameInput = h('input', { type: 'text', placeholder: 'uzantı adı (ör. design-md)' });
    const commandInput = h('input', { type: 'text', placeholder: '/yol/python -m paket' });
    const urlInput = h('input', { type: 'text', placeholder: 'http://127.0.0.1:8951/mcp', style: 'display:none' });
    kind.addEventListener('change', () => {
      const stdio = kind.value === 'stdio';
      commandInput.style.display = stdio ? '' : 'none';
      urlInput.style.display = stdio ? 'none' : '';
    });
    const addBtn = h('button', {
      class: 'btn primary small',
      text: 'Uzantı ekle',
      onclick: async () => {
        const name = nameInput.value.trim();
        if (!name) {
          toast('Uzantı adı gerekli.', 'bad');
          return;
        }
        let extension;
        if (kind.value === 'stdio') {
          const parts = commandInput.value.trim().split(/\s+/).filter(Boolean);
          if (!parts.length) {
            toast('Komut gerekli.', 'bad');
            return;
          }
          extension = { type: 'mcp', server: { name, command: parts[0], args: parts.slice(1), env: [] } };
        } else {
          const url = urlInput.value.trim();
          if (!url) {
            toast('URL gerekli.', 'bad');
            return;
          }
          extension = { type: 'mcp', server: { type: 'http', name, url, headers: [] } };
        }
        try {
          const out = await api('/api/extensions', { method: 'POST', body: { extension, enabled: true } });
          settingsCache.extensions = out;
          toast('Uzantı eklendi.', 'ok');
          renderSettingsBody();
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    });

    return [
      settingsCard(
        'Uzantılar (MCP)',
        'Yetenek ekleyen MCP sunucuları ve yerleşik platform uzantıları. Değişiklikler yeni turlarda etkili olur.',
        [h('div', { class: 'list' }, rows.length ? rows : [h('div', { class: 'hint muted', text: 'Kayıtlı uzantı yok.' })])]
      ),
      settingsCard('Yeni MCP uzantısı', 'stdio komutu veya HTTP adresi ile MCP sunucusu ekleyin.', [
        h('div', { class: 'grid-2' }, [h('div', { class: 'field' }, [h('label', { text: 'Tür' }), kind]), h('div', { class: 'field' }, [h('label', { text: 'Ad' }), nameInput])]),
        h('div', { class: 'field' }, [h('label', { text: 'Komut / URL' }), commandInput, urlInput]),
        h('div', { class: 'card-actions' }, [addBtn]),
      ]),
      renderMcpCatalogCard(),
    ];
  }

  function renderAgentsTab() {
    const agents = state.agents || [];
    const rows = agents.map((agent) =>
      h('div', { class: 'agent-item' }, [
        h('span', { class: 'a-name', text: agent.mention || `@${agent.name}` }),
        h('span', { class: 'a-desc', text: agent.description || '' }),
        h('span', { style: 'flex:1' }),
        h('span', { class: 'badge', text: String(agent.sourceType || agent.source_type || 'agent') }),
      ])
    );

    const nameInput = h('input', { type: 'text', placeholder: 'ajan adı (ör. reviewer)' });
    const descInput = h('input', { type: 'text', placeholder: 'kısa açıklama' });
    const instrInput = h('textarea', { class: 'input', spellcheck: 'false' });
    instrInput.placeholder = 'Bu ajanın görev talimatları… (ör. “Kod değişikliklerini güvenlik, performans ve okunabilirlik açısından incele.”)';
    const create = h('button', {
      class: 'btn primary small',
      text: 'Ajan dosyası oluştur',
      onclick: async () => {
        if (!nameInput.value.trim()) {
          toast('Ajan adı gerekli.', 'bad');
          return;
        }
        try {
          const out = await api('/api/agents', {
            method: 'POST',
            body: { name: nameInput.value, description: descInput.value, instructions: instrInput.value },
          });
          toast(`Ajan oluşturuldu: ${out.path}`, 'ok');
          state.agents = (await api('/api/agents')).agents || [];
          renderSettingsBody();
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    });

    const listCard = settingsCard(
      'Ajanlar (multi-agent)',
      'goose @mention ile çağrılabilen alt ajanları .goose/agents, .claude/agents ve .agents/agents klasörlerinden yükler. Summon uzantısı açıkken ajanlar bağımsız bağlamda görev devralabilir.',
      [h('div', { class: 'list' }, rows.length ? rows : [h('div', { class: 'hint muted', text: 'Henüz ajan tanımlı değil. Aşağıdan ilk ajanını oluştur.' })])]
    );

    const createCard = settingsCard('Yeni ajan', 'Sohbette @ad ile çağırabileceğin bir alt ajan tanımla.', [
      h('div', { class: 'grid-2' }, [
        h('div', { class: 'field' }, [h('label', { text: 'Ad' }), nameInput]),
        h('div', { class: 'field' }, [h('label', { text: 'Açıklama' }), descInput]),
      ]),
      h('div', { class: 'field' }, [h('label', { text: 'Talimatlar' }), instrInput]),
      h('div', { class: 'card-actions' }, [create]),
    ]);

    const hintCard = settingsCard('Nasıl çalışır?', null, [
      h('div', { class: 'hint', html: [
        '• Sohbette <code>@ajan-adı</code> yazınca öneri listesi çıkar; seçtiğinizde görev o ajana devredilir.',
        '• Ajanlar bağımsız bağlamda çalışır (summon/delegate); büyük işleri paralel parçalara bölmek için idealdir.',
        '• Ajan dosyası YAML ön bilgisi (<code>name</code>, <code>description</code>) + markdown talimat gövdesidir.',
        '• Yerel: <code>.goose/agents/</code> · Global: <code>~/.config/goose/agents/</code>',
      ].join('<br>') }),
    ]);

    return [listCard, createCard, hintCard];
  }

  function renderMemoryTab() {
    const memory = state.memory || { path: '', content: '', exists: false };
    const status = state.memoryStatus || { running: false };
    const editor = h('textarea', { class: 'input', spellcheck: 'false' });
    editor.value = memory.content || '';
    editor.placeholder = 'MEMORY.md henüz yok. “Bu sohbeti hafızaya işle” ile oluşturabilir veya elle yazabilirsiniz.';

    const save = h('button', {
      class: 'btn small primary',
      text: 'MEMORY.md kaydet',
      onclick: async () => {
        try {
          await api('/api/memory', { method: 'PUT', body: { path: memory.path, content: editor.value } });
          toast('Hafıza dosyası kaydedildi.', 'ok');
          state.memory = await api('/api/memory');
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    });

    const s = currentSession();
    const consolidate = h('button', {
      class: 'btn small',
      text: status.running ? 'Hafıza işleniyor…' : 'Bu sohbeti hafızaya işle',
      disabled: status.running || !s,
      onclick: async () => {
        if (!s) {
          toast('Önce bir sohbet açın.', 'bad');
          return;
        }
        try {
          await api('/api/memory/consolidate', { method: 'POST', body: { sessionId: s.id } });
          toast('Hafıza çıkarımı başladı; bitince burada görünecek.', 'ok');
          setTimeout(async () => {
            state.memoryStatus = await api('/api/memory/status').catch(() => status);
            state.memory = await api('/api/memory').catch(() => memory);
            if (state.settingsTab === 'memory') renderSettingsBody();
          }, 4000);
        } catch (err) {
          toast(err.message, 'bad');
        }
      },
    });

    const recallToggle = h('input', { type: 'checkbox' });
    const recallEntry = (settingsCache.extensions?.extensions || []).find((e) => (e.extension?.name || '').toLowerCase() === 'chatrecall' || (e.configKey || '') === 'chatrecall');
    recallToggle.checked = !!(recallEntry && recallEntry.enabled);
    recallToggle.addEventListener('change', async () => {
      if (!recallEntry) {
        toast('chatrecall uzantısı bulunamadı.', 'bad');
        recallToggle.checked = false;
        return;
      }
      try {
        await api('/api/extensions/enabled', { method: 'POST', body: { configKey: recallEntry.configKey, enabled: recallToggle.checked } });
        toast(`Chat Recall ${recallToggle.checked ? 'açık' : 'kapalı'}`, 'ok');
        settingsCache.extensions = await api('/api/extensions');
      } catch (err) {
        recallToggle.checked = !recallToggle.checked;
        toast(err.message, 'bad');
      }
    });

    const fileCard = settingsCard(
      'Proje hafızası (MEMORY.md)',
      'Kalıcı bilgiler bu dosyada tutulur. goose, MEMORY.md dosyasını bağlam dosyası olarak okur; böylece her yeni sohbet geçmiş kararları bilir.',
      [
        h('div', { class: 'field' }, [h('label', { text: memory.path || 'MEMORY.md' }), editor]),
        h('div', { class: 'card-actions' }, [save, consolidate]),
      ],
      h('span', { class: `badge ${memory.exists ? 'ok' : ''}`, text: memory.exists ? 'var' : 'yok' })
    );

    const howCard = settingsCard(
      'Hafıza pekiştirme (memory consolidation) nasıl çalışır?',
      null,
      [
        h('div', { class: 'hint', html: [
          '• <b>Hafızaya işle:</b> bu sohbetin dökümü ayrı bir goose oturumunda analiz edilir; tekrar kullanılabilir kararlar, komutlar, tuzaklar ve tercihler MEMORY.md’ye <i>birleştirilerek</i> yazılır (en fazla 80 satır, tekrarlar temizlenir).',
          '• <b>Chat Recall:</b> geçmiş sohbetlerde arama ve oturum özeti yüklemeyi sağlar; açıksa goose “hatırla” tipi isteklerde eski konuşmaları tarar.',
          '• <b>Bağlam özetleme:</b> Model ve bağlam sekmesindeki eşik ile uzun turlarda bağlam sıkıştırılır; MEMORY.md bundan bağımsız kalıcıdır.',
        ].join('<br>') }),
        h('div', { class: 'field', style: 'margin-top:12px' }, [
          h('div', { style: 'display:flex;align-items:center;gap:10px' }, [
            h('label', { class: 'switch' }, [recallToggle, h('span', { class: 'track' })]),
            h('span', { style: 'font-size:12.5px;color:var(--ink-muted)', text: 'Chat Recall uzantısı' }),
          ]),
        ]),
      ]
    );

    return [fileCard, howCard];
  }

  function renderMcpCatalogCard() {
    const catalog = state.mcpCatalog || { catalog: [], installed: [] };
    const installed = new Set((catalog.installed || []).map((i) => (i.command || '').trim()));
    const items = (catalog.catalog || []).map((item) => {
      const command = [item.command, ...(item.args || [])].join(' ');
      const already = [...installed].some((c) => c.startsWith(item.command) && c.includes((item.args || [])[0] || ''));
      const btn = h('button', {
        class: `btn small ${already ? '' : 'primary'}`,
        text: already ? 'kurulu' : 'ekle',
        disabled: already,
        onclick: async () => {
          try {
            await api('/api/extensions', {
              method: 'POST',
              body: {
                extension: { type: 'mcp', server: { name: item.name, command: item.command, args: item.args, env: [] } },
                enabled: true,
              },
            });
            toast(`${item.name} eklendi.`, 'ok');
            const [ext, cat] = await Promise.all([api('/api/extensions'), api('/api/mcp/catalog')]);
            settingsCache.extensions = ext;
            state.mcpCatalog = cat;
            renderSettingsBody();
          } catch (err) {
            toast(err.message, 'bad');
          }
        },
      });
      return h('div', { class: 'cap' }, [
        h('h3', {}, [item.name]),
        h('p', { text: item.description }),
        h('div', { class: 'cap-actions' }, [h('span', { class: 'tag', text: command.split(' ').slice(0, 2).join(' ') }), btn]),
      ]);
    });
    return settingsCard(
      'MCP kataloğu',
      'Tek tıkla yaygın MCP sunucularını ekleyin. Kurulumdan sonra araçlar yeni turlarda görünür.',
      [h('div', { class: 'cap-grid' }, items)]
    );
  }

  function renderPermissionsTab() {
    const data = settingsCache.tools;
    if (!data || !data.tools) {
      return [
        settingsCard('Araç izinleri', 'Araç listesi alınamadı.', [
          h('div', { class: 'hint muted', text: 'goose ACP bağlantısı kurulamadı veya oturum açılamadı.' }),
          h('button', { class: 'btn small', text: 'Yeniden dene', onclick: async () => { await loadTabData('permissions'); renderSettingsBody(); } }),
        ]),
      ];
    }
    const tools = data.tools.slice().sort((a, b) => a.name.localeCompare(b.name));
    const body = h('div', { style: 'max-height:52vh;overflow:auto' });
    const table = h('table', { class: 'tbl' }, [
      h('thead', {}, [h('tr', {}, [h('th', { text: 'Araç' }), h('th', { text: 'İzin' })])]),
    ]);
    const tbody = h('tbody');
    for (const tool of tools) {
      const select = h(
        'select',
        {
          onchange: async (event) => {
            try {
              await api('/api/permissions', {
                method: 'PUT',
                body: { toolPermissions: [{ toolName: tool.name, permission: event.target.value }] },
              });
              toast(`${tool.name}: ${event.target.value}`, 'ok');
            } catch (err) {
              toast(err.message, 'bad');
            }
          },
        },
        [
          { v: 'always_allow', t: 'her zaman izin ver' },
          { v: 'ask_before', t: 'sor' },
          { v: 'never_allow', t: 'asla izin verme' },
        ].map((o) => h('option', { value: o.v, text: o.t, selected: (tool.permission || 'ask_before') === o.v }))
      );
      tbody.append(
        h('tr', {}, [
          h('td', {}, [
            h('div', { class: 'mono', text: tool.name }),
            h('div', { style: 'font-size:11px;color:var(--ink-tertiary);max-width:520px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: tool.description || '' }),
          ]),
          h('td', { style: 'width:190px' }, [select]),
        ])
      );
    }
    table.append(tbody);
    body.append(table);

    const refresh = h('button', {
      class: 'btn small',
      text: 'Yenile',
      onclick: async () => {
        settingsCache.tools = null;
        await loadTabData('permissions');
        renderSettingsBody();
      },
    });

    return [
      settingsCard(
        'Araç izinleri',
        'Hangi araçların onay istemeden çalışacağını belirleyin. "sor" seçili araçlar approve/smart_approve modunda izin kartı açar; bu ayar tüm oturumlar için geçerlidir.',
        [body],
        refresh
      ),
    ];
  }

  function renderPromptsTab() {
    const prompts = settingsCache.prompts?.prompts || [];
    const commands = settingsCache.commands?.commands || [];
    const cmdList = h('div', { class: 'provider-pill' }, commands.map((c) => h('span', { class: 'pp', title: c.description || '', text: `/${c.name}` })));
    const cmdCard = settingsCard('Eğik çizgi komutları', 'Sohbet kutusunda "/" yazınca önerilir.', [cmdList]);

    const items = prompts.map((prompt) => {
      const textarea = h('textarea', { class: 'input', spellcheck: 'false' });
      textarea.value = prompt.userContent || prompt.defaultContent || '';
      const save = h('button', {
        class: 'btn small primary',
        text: 'Kaydet',
        onclick: async () => {
          try {
            await api('/api/prompts', { method: 'PUT', body: { name: prompt.name, content: textarea.value } });
            toast(`${prompt.name} kaydedildi.`, 'ok');
            await loadTabData('prompts');
            renderSettingsBody();
          } catch (err) {
            toast(err.message, 'bad');
          }
        },
      });
      const reset = h('button', {
        class: 'btn small subtle',
        text: 'Varsayılana dön',
        onclick: async () => {
          if (!confirm(`${prompt.name} varsayılan içeriğe dönsün mü?`)) return;
          try {
            await api('/api/prompts/reset', { method: 'POST', body: { name: prompt.name } });
            toast('Sıfırlandı.', 'ok');
            await loadTabData('prompts');
            renderSettingsBody();
          } catch (err) {
            toast(err.message, 'bad');
          }
        },
      });
      return h('details', { class: 'prompt-item' }, [
        h('summary', {}, [
          h('span', { style: 'font-family:var(--mono);font-size:12px', text: prompt.name }),
          h('span', { class: `badge ${prompt.isCustomized ? 'ok' : ''}`, text: prompt.isCustomized ? 'özelleştirilmiş' : 'varsayılan' }),
          h('span', { style: 'flex:1' }),
          h('span', { style: 'font-size:11.5px;color:var(--ink-tertiary)', text: prompt.description || '' }),
        ]),
        h('div', { class: 'body' }, [textarea, h('div', { class: 'card-actions', style: 'margin-top:8px' }, [save, reset])]),
      ]);
    });

    const promptCard = settingsCard(
      'Sistem prompt şablonları',
      'goose’un davranışını belirleyen şablonlar. Değişiklikler yeni turlarda geçerli olur.',
      [h('div', { class: 'list' }, items.length ? items : [h('div', { class: 'hint muted', text: 'Şablon bulunamadı.' })])]
    );

    return [cmdCard, promptCard];
  }

  function renderConnectionTab() {
    const app = state.app || {};
    const restartBtn = h('button', {
      class: 'btn small',
      text: 'goose sunucusunu yeniden başlat',
      onclick: async (event) => {
        event.target.disabled = true;
        event.target.textContent = 'Başlatılıyor…';
        try {
          const out = await api('/api/goose/restart', { method: 'POST' });
          toast(`goose serve yeniden başladı (port ${out.port}).`, 'ok');
          await refreshSessions();
        } catch (err) {
          toast(err.message, 'bad');
        } finally {
          event.target.disabled = false;
          event.target.textContent = 'goose sunucusunu yeniden başlat';
        }
      },
    });

    return [
      settingsCard(
        'Bağlantı',
        'Arayüz, goose ACP sunucusuna yerel WebSocket üzerinden bağlanır. Portlar doluysa boş olanı otomatik seçer.',
        [
          h('dl', { class: 'kv' }, [
            h('dt', { text: 'Web arayüzü' }),
            h('dd', { text: `http://127.0.0.1:${app.webPort || location.port}` }),
            h('dt', { text: 'ACP portu' }),
            h('dd', { text: app.acpPort ? String(app.acpPort) : '—' }),
            h('dt', { text: 'goose sürümü' }),
            h('dd', { text: state.version || app.version || '—' }),
            h('dt', { text: 'goose ikilisi' }),
            h('dd', { text: app.gooseBin || '—' }),
            h('dt', { text: 'Çalışma dizini' }),
            h('dd', { text: app.cwd || '—' }),
          ]),
          h('div', { class: 'card-actions', style: 'margin-top:14px' }, [restartBtn]),
        ],
        h('span', { class: `badge ${state.connected ? 'ok' : 'bad'}`, text: state.connected ? 'bağlı' : 'bağlı değil' })
      ),
    ];
  }

  function renderAboutTab() {
    return [
      settingsCard('Hakkında', null, [
        h('p', { class: 'card-desc', text: 'goose web UI · ACP (Agent Client Protocol) üzerinden çalışır. Sohbetler goose’un kendi oturum deposunda saklanır; bu arayüz yalnızca bir istemcidir. Tasarım dili design-md-mcp koleksiyonundaki Linear sisteminden uyarlanmıştır.' }),
        h('div', { class: 'provider-pill' }, [
          h('span', { class: 'pp on', text: `ACP :${state.app?.acpPort || '—'}` }),
          h('span', { class: 'pp', text: `web :${state.app?.webPort || location.port}` }),
          h('span', { class: 'pp', text: state.version ? `goose ${state.version}` : 'goose' }),
        ]),
        h('div', { class: 'subhead', text: 'Klavye kısayolları' }),
        h('dl', { class: 'kv' }, [
          h('dt', { text: 'Ctrl/Cmd+K' }),
          h('dd', { text: 'yeni sohbet' }),
          h('dt', { text: 'Enter / Shift+Enter' }),
          h('dd', { text: 'gönder / yeni satır' }),
          h('dt', { text: '/ komutu' }),
          h('dd', { text: 'komut önerileri' }),
          h('dt', { text: 'Esc' }),
          h('dd', { text: 'ayarları kapat' }),
        ]),
      ]),
    ];
  }

  function fillModelRow(row, provider, currentModel) {
    row.innerHTML = '';
    const models = provider && Array.isArray(provider.models) ? provider.models : [];
    const ids = models.map((m) => (typeof m === 'string' ? m : m.id)).filter(Boolean);
    const extras = (state.modelExtras || {})[provider && provider.providerId] || [];
    for (const extra of extras) if (!ids.includes(extra)) ids.push(extra);
    const listId = 'model-list';
    const input = h('input', { type: 'text', value: currentModel || '', list: listId, placeholder: 'model kimliği' });
    const datalist = h('datalist', { id: listId }, ids.map((id) => h('option', { value: id })));
    row.append(input, datalist);
    if (ids.length) {
      const select = h(
        'select',
        {
          onchange: (event) => {
            if (event.target.value) input.value = event.target.value;
          },
        },
        [h('option', { value: '', text: 'listeden seç…' }), ...ids.map((id) => h('option', { value: id, text: id }))]
      );
      row.append(select);
    }
    row.append(
      h('button', {
        class: 'btn small',
        text: '＋ model ekle',
        onclick: () => openModelAdd(provider ? provider.providerId : ''),
      })
    );
  }

  /* ------------------------------------------------------------------ */
  /* model picker menu (topbar chip)                                     */
  /* ------------------------------------------------------------------ */

  function closeModelMenu() {
    $('#model-menu').classList.add('hidden');
  }

  async function applyModelChoice(modelId, providerId) {
    const s = currentSession();
    try {
      if (providerId && providerId !== currentProviderId(s)) {
        if (s) {
          await api(`/api/sessions/${encodeURIComponent(s.id)}/config`, {
            method: 'POST',
            body: { configId: 'provider', value: providerId },
          });
        } else {
          await api('/api/defaults', { method: 'PUT', body: { providerId, modelId: modelId || null } });
          state.defaults = { providerId, modelId };
        }
      }
      if (modelId) {
        if (s) {
          const out = await api(`/api/sessions/${encodeURIComponent(s.id)}/config`, {
            method: 'POST',
            body: { configId: 'model', value: modelId },
          });
          if (out && out.configOptions) s.configOptions = out.configOptions;
        } else {
          const out = await api('/api/defaults', {
            method: 'PUT',
            body: { providerId: providerId || state.defaults.providerId, modelId },
          });
          state.defaults = out;
        }
      }
      renderHeader();
      toast(`Model: ${modelId || 'varsayılan'}${providerId ? ' · ' + providerLabel(providerId) : ''}`, 'ok');
      closeModelMenu();
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  async function openModelMenu(anchor) {
    await loadProviders();
    const s = currentSession();
    const menu = $('#model-menu');
    menu.innerHTML = '';

    const search = h('input', { type: 'text', placeholder: 'model ara…', spellcheck: 'false' });
    const providerSelect = h('select', {});
    const list = h('div', { class: 'mm-list' });

    const available = state.providers
      .slice()
      .sort((a, b) => Number(b.available) - Number(a.available) || a.providerName.localeCompare(b.providerName));
    for (const provider of available) {
      providerSelect.append(
        h('option', {
          value: provider.providerId,
          text: `${provider.providerName}${provider.available ? '' : ' (hazır değil)'}`,
          selected: provider.providerId === currentProviderId(s),
        })
      );
    }

    const renderList = () => {
      list.innerHTML = '';
      const providerId = providerSelect.value;
      const provider = providerEntry(providerId);
      const models = provider && Array.isArray(provider.models) ? provider.models.map((m) => (typeof m === 'string' ? { id: m } : m)) : [];
      const extras = (state.modelExtras || {})[providerId] || [];
      for (const extra of extras) {
        if (!models.some((m) => m.id === extra)) models.push({ id: extra });
      }
      const current = currentModelId(s) || state.defaults.modelId;
      const query = search.value.trim().toLowerCase();
      const filtered = models.filter((m) => !query || m.id.toLowerCase().includes(query)).slice(0, 300);
      if (!filtered.length) {
        list.append(h('div', { class: 'list-empty', text: 'Model bulunamadı. Aşağıdan model ekleyebilirsin.' }));
      }
      for (const model of filtered) {
        const isCurrent = providerId === currentProviderId(s) && model.id === current;
        list.append(
          h('button', {
            class: `mm-item${isCurrent ? ' current' : ''}`,
            onclick: () => applyModelChoice(model.id, providerId),
          }, [
            h('span', { class: 'mm-check', text: isCurrent ? '✓' : '' }),
            h('span', { text: model.id }),
            model.contextLimit || model.context_limit
              ? h('span', { class: 'mm-ctx', text: `${Math.round(Number(model.contextLimit || model.context_limit) / 1000)}k` })
              : null,
          ])
        );
      }
    };

    search.addEventListener('input', renderList);
    providerSelect.addEventListener('change', renderList);

    menu.append(
      h('div', { class: 'mm-head' }, [search, h('div', { class: 'mm-provider' }, [providerSelect])]),
      list,
      h('div', { class: 'mm-foot' }, [
        h('button', {
          class: 'btn small',
          text: '＋ model ekle',
          onclick: () => {
            closeModelMenu();
            openModelAdd(providerSelect.value);
          },
        }),
        h('button', {
          class: 'btn small subtle',
          text: 'tüm sağlayıcılar',
          onclick: () => {
            closeModelMenu();
            openSettings('general');
          },
        }),
      ])
    );

    renderList();
    const rect = anchor.getBoundingClientRect();
    menu.style.top = `${rect.bottom + 6}px`;
    menu.style.left = `${Math.max(8, rect.right - 400)}px`;
    menu.classList.remove('hidden');
    setTimeout(() => search.focus(), 30);
  }

  /* ------------------------------------------------------------------ */
  /* model add (cloud + local)                                           */
  /* ------------------------------------------------------------------ */

  async function openModelAdd(providerId) {
    const provider = providerEntry(providerId);
    state.modelAddProvider = providerId;
    $('#model-add-title').textContent = 'Model ekle' + (provider ? ` · ${provider.providerName}` : '');
    $('#model-add-provider').textContent = providerId ? `Sağlayıcı: ${providerId}` : 'Sağlayıcı seçilmedi';
    $('#model-add').classList.remove('hidden');
    $('#model-add-list').innerHTML = '<div class="list-empty">Modeller getiriliyor…</div>';
    await refreshModelAdd();
  }

  function closeModelAdd() {
    $('#model-add').classList.add('hidden');
  }

  async function refreshModelAdd() {
    const providerId = state.modelAddProvider || '';
    const list = $('#model-add-list');
    try {
      const data = await api(`/api/models/discover?providerId=${encodeURIComponent(providerId)}`);
      state.modelExtras = data.extras || state.modelExtras || {};
      renderModelAdd(data);
    } catch (err) {
      list.innerHTML = '';
      list.append(h('div', { class: 'list-empty', text: `Modeller alınamadı: ${err.message}` }));
    }
  }

  function modelRow(model, sourceLabel, providerId, sourceId) {
    return h('div', { class: 'row-item' }, [
      h('div', { class: 'ri-main' }, [
        h('div', { class: 'ri-title' }, [h('span', { style: 'font-family:var(--mono);font-size:12px', text: model })]),
        sourceLabel ? h('div', { class: 'ri-meta', text: sourceLabel }) : null,
      ]),
      h('button', {
        class: 'btn small primary',
        text: 'ekle',
        onclick: async (event) => {
          event.target.disabled = true;
          try {
            if (sourceId) {
              const out = await api('/api/models/local', { method: 'POST', body: { source: sourceId, model } });
              event.target.textContent = 'eklendi';
              toast(`${model} → ${out.providerId}`, 'ok');
              await loadProviders();
              renderSettingsBody();
            } else {
              const out = await api('/api/models', { method: 'POST', body: { providerId, model: { name: model } } });
              event.target.textContent = 'eklendi';
              toast(`${model} eklendi (${out.stored === 'provider-file' ? 'sağlayıcı dosyası' : 'arayüz listesi'}).`, 'ok');
              await loadProviders();
              renderSettingsBody();
            }
          } catch (err) {
            event.target.disabled = false;
            toast(err.message, 'bad');
          }
        },
      }),
    ]);
  }

  function renderModelAdd(data) {
    const list = $('#model-add-list');
    list.innerHTML = '';
    const providerId = state.modelAddProvider;

    if (data.error) {
      list.append(h('div', { class: 'notice', text: `Sağlayıcı model listesi alınamadı: ${data.error}` }));
    }

    const localBlock = h('div', { class: 'subhead', text: 'Lokal modeller' });
    list.append(localBlock);
    if (!data.local || !data.local.length) {
      list.append(h('div', { class: 'list-empty', text: 'Çalışan lokal model sunucusu bulunamadı (Unsloth 8888, FreeLLMAPI 8080, Ollama 11434, LM Studio 1234).' }));
    } else {
      const wrap = h('div', { class: 'list' });
      for (const source of data.local) {
        wrap.append(h('div', { class: 'ri-meta', text: `${source.name} · ${source.base}` }));
        for (const model of source.models) {
          wrap.append(modelRow(model, source.name, providerId, source.id));
        }
      }
      list.append(wrap);
    }

    list.append(h('div', { class: 'subhead', text: 'Bulut / sağlayıcı modelleri' }));
    if (!data.live || !data.live.length) {
      list.append(h('div', { class: 'list-empty', text: 'Sağlayıcı canlı model listesi döndürmedi. Aşağıdan elle ekleyebilirsin.' }));
    } else {
      const wrap = h('div', { class: 'list' });
      for (const model of data.live.slice(0, 200)) wrap.append(modelRow(model, 'canlı API', providerId));
      list.append(wrap);
    }

    const extras = (data.extras || {})[providerId] || [];
    if (extras.length) {
      list.append(h('div', { class: 'subhead', text: 'Bu sağlayıcı için eklediklerin' }));
      const wrap = h('div', { class: 'list' });
      for (const model of extras) {
        wrap.append(
          h('div', { class: 'row-item' }, [
            h('div', { class: 'ri-main' }, [h('div', { class: 'ri-title', text: model })]),
            h('button', {
              class: 'btn small subtle',
              text: 'kaldır',
              onclick: async () => {
                await api(`/api/models?providerId=${encodeURIComponent(providerId)}&name=${encodeURIComponent(model)}`, { method: 'DELETE' }).catch(() => {});
                await loadProviders();
                refreshModelAdd();
              },
            }),
          ])
        );
      }
      list.append(wrap);
    }
  }

  async function addManualModel() {
    const providerId = state.modelAddProvider;
    const name = $('#manual-model-id').value.trim();
    if (!providerId) {
      toast('Önce sağlayıcı seçin.', 'bad');
      return;
    }
    if (!name) {
      toast('Model kimliği gerekli.', 'bad');
      return;
    }
    try {
      await api('/api/models', {
        method: 'POST',
        body: {
          providerId,
          model: {
            name,
            context_limit: $('#manual-model-ctx').value.trim() || undefined,
            supports_vision: $('#manual-model-vision').checked,
            reasoning: $('#manual-model-reasoning').checked,
          },
        },
      });
      toast(`${name} eklendi.`, 'ok');
      $('#manual-model-id').value = '';
      $('#manual-model-ctx').value = '';
      await loadProviders();
      renderSettingsBody();
      refreshModelAdd();
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  /* ------------------------------------------------------------------ */
  /* attachments (files & folders)                                       */
  /* ------------------------------------------------------------------ */

  function renderAttachments() {
    const box = $('#attachments');
    box.innerHTML = '';
    if (!state.attachments.length) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    for (const item of state.attachments) {
      const chip = h('span', { class: 'attach-chip' }, [
        h('span', { class: 'kind', text: item.type === 'dir' ? 'klasör' : 'dosya' }),
        h('span', { text: item.path, title: item.path }),
        h('button', {
          text: '×',
          title: 'Kaldır',
          onclick: () => {
            state.attachments = state.attachments.filter((x) => x.path !== item.path);
            renderAttachments();
          },
        }),
      ]);
      box.append(chip);
    }
  }

  function addAttachment(item) {
    if (!item || !item.path) return;
    if (state.attachments.some((x) => x.path === item.path)) return;
    state.attachments.push({ path: item.path, type: item.type === 'dir' ? 'dir' : 'file' });
    renderAttachments();
  }

  async function openPicker(startPath) {
    state.picker = { path: null, selected: new Set(), data: null };
    $('#picker').classList.remove('hidden');
    await loadPickerPath(startPath || currentSession()?.cwd || state.app?.cwd);
  }

  function closePicker() {
    $('#picker').classList.add('hidden');
  }

  async function loadPickerPath(target) {
    try {
      const query = target ? `?path=${encodeURIComponent(target)}` : '';
      const data = await api(`/api/fs${query}`);
      state.picker.path = data.path;
      state.picker.data = data;
      $('#picker-path-input').value = data.path;
      renderPickerList();
    } catch (err) {
      toast(`Dizin açılamadı: ${err.message}`, 'bad');
    }
  }

  function formatSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function renderPickerList() {
    const list = $('#picker-list');
    list.innerHTML = '';
    const data = state.picker.data;
    if (!data) return;
    for (const dir of data.dirs || []) {
      list.append(
        h('button', { class: 'picker-row', onclick: () => loadPickerPath(dir.path) }, [
          h('span', { class: 'p-icon', text: '▸' }),
          h('span', { class: 'p-name', text: `${dir.name}/` }),
          h('span', { class: 'p-size', text: 'klasör' }),
        ])
      );
    }
    for (const file of data.files || []) {
      const checkbox = h('input', { type: 'checkbox' });
      checkbox.checked = state.picker.selected.has(file.path);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) state.picker.selected.add(file.path);
        else state.picker.selected.delete(file.path);
        updatePickerHint();
      });
      list.append(
        h('label', { class: 'picker-row' }, [
          checkbox,
          h('span', { class: 'p-icon', text: '·' }),
          h('span', { class: 'p-name', text: file.name }),
          h('span', { class: 'p-size', text: formatSize(file.size) }),
        ])
      );
    }
    if (!(data.dirs || []).length && !(data.files || []).length) {
      list.append(h('div', { class: 'list-empty', text: 'Boş klasör.' }));
    }
    updatePickerHint();
  }

  function updatePickerHint() {
    const count = state.picker.selected.size;
    $('#picker-hint').textContent = count
      ? `${count} dosya seçildi.`
      : 'Dosyaları seçin; birden fazla seçim yapabilirsiniz.';
    $('#btn-pick-add').disabled = count === 0;
  }

  /* ------------------------------------------------------------------ */
  /* slash commands                                                      */
  /* ------------------------------------------------------------------ */

  async function loadCommands() {
    if (state.commandsLoaded) return;
    try {
      const out = await api(`/api/commands?cwd=${encodeURIComponent(currentSession()?.cwd || state.app?.cwd || '')}`);
      state.commands = out.commands || [];
      state.commandsLoaded = true;
    } catch {
      state.commands = [];
    }
  }

  function hideCommandPopup() {
    $('#command-pop').classList.add('hidden');
    $('#command-pop').innerHTML = '';
  }

  async function updateCommandPopup() {
    const input = $('#input');
    const value = input.value;
    const match = value.match(/^\/([a-zA-Z0-9_-]*)$/);
    if (!match) {
      hideCommandPopup();
      return;
    }
    await loadCommands();
    const prefix = match[1].toLowerCase();
    const items = state.commands.filter((c) => c.name.toLowerCase().startsWith(prefix)).slice(0, 8);
    const pop = $('#command-pop');
    pop.innerHTML = '';
    if (!items.length) {
      hideCommandPopup();
      return;
    }
    for (const cmd of items) {
      pop.append(
        h('button', {
          class: 'cmd-item',
          onclick: () => {
            input.value = `/${cmd.name} `;
            hideCommandPopup();
            input.focus();
          },
        }, [
          h('span', { class: 'c-name', text: `/${cmd.name}` }),
          h('span', { class: 'c-desc', text: cmd.description || '' }),
        ])
      );
    }
    pop.classList.remove('hidden');
  }

  async function loadAgents() {
    if (state.agentsLoaded) return;
    try {
      const out = await api(`/api/agents?cwd=${encodeURIComponent(currentSession()?.cwd || state.app?.cwd || '')}`);
      state.agents = out.agents || [];
      state.agentsLoaded = true;
    } catch {
      state.agents = [];
    }
  }

  function hideAgentPopup() {
    $('#agent-pop').classList.add('hidden');
    $('#agent-pop').innerHTML = '';
  }

  async function updateAgentPopup() {
    const input = $('#input');
    const match = input.value.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
    if (!match) {
      hideAgentPopup();
      return;
    }
    await loadAgents();
    const prefix = match[1].toLowerCase();
    const items = state.agents.filter((a) => a.name.toLowerCase().startsWith(prefix)).slice(0, 8);
    const pop = $('#agent-pop');
    pop.innerHTML = '';
    if (!items.length) {
      hideAgentPopup();
      return;
    }
    for (const agent of items) {
      pop.append(
        h('button', {
          class: 'cmd-item',
          onclick: () => {
            input.value = input.value.replace(/(?:^|\s)@([a-zA-Z0-9._-]*)$/, ` @${agent.name} `);
            hideAgentPopup();
            input.focus();
          },
        }, [
          h('span', { class: 'c-name', text: `@${agent.name}` }),
          h('span', { class: 'c-desc', text: agent.description || '' }),
        ])
      );
    }
    pop.classList.remove('hidden');
  }

  /* ------------------------------------------------------------------ */
  /* session menu                                                        */
  /* ------------------------------------------------------------------ */

  function closeMenu() {
    $('#session-menu').classList.add('hidden');
  }

  function openSessionMenu(anchor) {
    const s = currentSession();
    if (!s) {
      toast('Önce bir sohbet açın.');
      return;
    }
    const menu = $('#session-menu');
    menu.innerHTML = '';
    const item = (label, onClick, danger) =>
      h('button', { class: danger ? 'danger' : '', text: label, onclick: () => { closeMenu(); onClick(); } });

    menu.append(
      item('Yeniden adlandır', async () => {
        const next = prompt('Sohbet adı:', s.title || '');
        if (!next) return;
        try {
          await api(`/api/sessions/${encodeURIComponent(s.id)}/rename`, { method: 'POST', body: { title: next } });
          s.title = next;
          renderHeader();
          refreshSessions();
          toast('Yeniden adlandırıldı.', 'ok');
        } catch (err) {
          toast(err.message, 'bad');
        }
      }),
      item('Bağlamı özetle', async () => {
        try {
          await api(`/api/sessions/${encodeURIComponent(s.id)}/compact`, { method: 'POST' });
          toast('Özetleme başlatıldı.', 'ok');
        } catch (err) {
          toast(err.message, 'bad');
        }
      }),
      item('Markdown olarak dışa aktar', () => exportSession(s.id, 'markdown')),
      item('JSON olarak dışa aktar', () => exportSession(s.id, 'json')),
      h('div', { class: 'sep' }),
      item('Sohbeti sil', async () => {
        if (!confirm('Bu sohbet kalıcı olarak silinsin mi?')) return;
        try {
          await api(`/api/sessions/${encodeURIComponent(s.id)}`, { method: 'DELETE' });
          state.sessionsById.delete(s.id);
          newChat();
          refreshSessions();
          toast('Sohbet silindi.', 'ok');
        } catch (err) {
          toast(err.message, 'bad');
        }
      }, true)
    );

    const rect = anchor.getBoundingClientRect();
    menu.style.top = `${rect.bottom + 6}px`;
    menu.style.left = `${Math.max(8, rect.right - 210)}px`;
    menu.classList.remove('hidden');
  }

  async function exportSession(sessionId, format) {
    try {
      const out = await api(`/api/sessions/${encodeURIComponent(sessionId)}/export?format=${format}`);
      const blob = new Blob([out.data || ''], { type: format === 'markdown' ? 'text/markdown' : 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = h('a', { href: url, download: `${sessionId}.${format === 'markdown' ? 'md' : 'json'}` });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Dışa aktarıldı.', 'ok');
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  async function compactCurrent() {
    const s = currentSession();
    if (!s) {
      toast('Önce bir sohbet açın.', 'bad');
      return;
    }
    try {
      await api(`/api/sessions/${encodeURIComponent(s.id)}/compact`, { method: 'POST' });
      toast('Bağlam özetleniyor…', 'ok');
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  /* ------------------------------------------------------------------ */
  /* events                                                              */
  /* ------------------------------------------------------------------ */

  function cycleEffort() {
    const values = ['off', 'low', 'medium', 'high', 'max'];
    const s = currentSession();
    const next = values[(values.indexOf(currentEffort(s)) + 1) % values.length];
    state.thinkingEffort = next;
    if (s) {
      api(`/api/sessions/${encodeURIComponent(s.id)}/config`, { method: 'POST', body: { configId: 'thinking_effort', value: next } })
        .then(() => {
          const opt = (s.configOptions || []).find((o) => o.id === 'thinking_effort');
          if (opt) opt.currentValue = next;
          renderHeader();
          toast(`Düşünme yoğunluğu: ${next}`, 'ok');
        })
        .catch((err) => toast(err.message, 'bad'));
    }
    api('/api/preferences', { method: 'PUT', body: { key: 'gooseThinkingEffort', value: next } }).catch(() => {});
    renderHeader();
  }

  function cycleMode() {
    const s = currentSession();
    const modes = ['auto', 'approve', 'smart_approve'];
    const current = sessionMode(s);
    const next = modes[(modes.indexOf(current) + 1) % modes.length];
    if (s) {
      api(`/api/sessions/${encodeURIComponent(s.id)}/config`, { method: 'POST', body: { configId: 'mode', value: next } })
        .then(() => {
          s.modes = { ...(s.modes || {}), currentModeId: next };
          renderHeader();
          toast(`Onay modu: ${next}`, 'ok');
        })
        .catch((err) => toast(err.message, 'bad'));
    } else {
      state.settingsMode = next;
      api('/api/settings', { method: 'PUT', body: { mode: next } }).catch(() => {});
      renderHeader();
      toast(`Yeni sohbetler için onay modu: ${next}`, 'ok');
    }
  }

  function bindEvents() {
    $('#btn-new').addEventListener('click', () => {
      newChat();
      if (window.innerWidth <= 860) $('.sidebar').classList.remove('open');
    });
    $('#btn-settings').addEventListener('click', () => openSettings());
    $('#btn-close-settings').addEventListener('click', closeSettings);
    $('#settings').addEventListener('click', (event) => {
      if (event.target.id === 'settings') closeSettings();
    });
    $('#chip-mode').addEventListener('click', cycleMode);
    $('#chip-effort').addEventListener('click', cycleEffort);
    $('#chip-model').addEventListener('click', (event) => {
      event.stopPropagation();
      if ($('#model-menu').classList.contains('hidden')) openModelMenu(event.currentTarget);
      else closeModelMenu();
    });
    $('#chip-cwd').addEventListener('click', () => openSettings('general'));
    $('#btn-menu').addEventListener('click', () => $('.sidebar').classList.toggle('open'));

    $('#btn-attach').addEventListener('click', () => openPicker());
    $('#btn-compact').addEventListener('click', compactCurrent);
    $('#btn-session-menu').addEventListener('click', (event) => {
      event.stopPropagation();
      openSessionMenu(event.currentTarget);
    });
    $('#btn-close-model-add').addEventListener('click', closeModelAdd);
    $('#model-add').addEventListener('click', (event) => {
      if (event.target.id === 'model-add') closeModelAdd();
    });
    $('#btn-refresh-models').addEventListener('click', refreshModelAdd);
    $('#btn-scan-local').addEventListener('click', refreshModelAdd);
    $('#btn-manual-add').addEventListener('click', addManualModel);
    $('#btn-close-picker').addEventListener('click', closePicker);
    $('#picker').addEventListener('click', (event) => {
      if (event.target.id === 'picker') closePicker();
    });
    $('#btn-up').addEventListener('click', () => {
      const parent = state.picker.data?.parent;
      if (parent) loadPickerPath(parent);
    });
    $('#btn-go').addEventListener('click', () => loadPickerPath($('#picker-path-input').value.trim()));
    $('#picker-path-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') loadPickerPath($('#picker-path-input').value.trim());
    });
    $('#btn-pick-dir').addEventListener('click', () => {
      addAttachment({ path: state.picker.path, type: 'dir' });
      closePicker();
    });
    $('#btn-pick-add').addEventListener('click', () => {
      for (const p of state.picker.selected) addAttachment({ path: p, type: 'file' });
      closePicker();
    });
    document.addEventListener('click', (event) => {
      if (!event.target.closest('#session-menu')) closeMenu();
      if (!event.target.closest('#model-menu') && !event.target.closest('#chip-model')) closeModelMenu();
    });

    const input = $('#input');
    input.addEventListener('input', () => {
      autosize();
      updateCommandPopup();
      updateAgentPopup();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
      }
    });
    $('#btn-send').addEventListener('click', sendMessage);
    $('#btn-stop').addEventListener('click', async () => {
      if (!state.currentId) return;
      try {
        await api(`/api/sessions/${encodeURIComponent(state.currentId)}/cancel`, { method: 'POST' });
        toast('Durdurma isteği gönderildi.');
      } catch (err) {
        toast(err.message, 'bad');
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        hideCommandPopup();
        hideAgentPopup();
        closeMenu();
        closeModelMenu();
        if (!$('#picker').classList.contains('hidden')) closePicker();
      if (!$('#model-add').classList.contains('hidden')) closeModelAdd();
      }
      if (event.key === 'Escape' && state.settingsOpen) closeSettings();
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        newChat();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* boot                                                                */
  /* ------------------------------------------------------------------ */

  async function boot() {
    bindEvents();
    document.addEventListener('goose:lang', () => {
      renderHeader();
      refreshSessions();
    });
    renderEmpty();
    renderHeader();
    connectWs();

    try {
      const s = await api('/api/state');
      state.app = s.app;
      if (window.GooseI18n && s.app && s.app.uiLang) window.GooseI18n.syncFromServer(s.app.uiLang);
      try {
        const d = await api('/api/models/discover');
        state.modelExtras = d.extras || {};
      } catch {
        state.modelExtras = {};
      }
      state.defaults = s.defaults || state.defaults;
      state.settingsMode = s.app?.mode || 'auto';
      state.settingsCwd = s.app?.cwd || '';
      state.selfCheck = !!s.app?.selfCheck;
      setVersion(s.app?.version);
      setConnected(!!s.app?.connected);
    } catch (err) {
      toast(`Durum alınamadı: ${err.message}`, 'bad');
    }

    await loadProviders();
    await refreshSessions();
    api('/api/preferences')
      .then((p) => {
        const t = (p.values || []).find((v) => v.key === 'autoCompactThreshold');
        state.autoCompactThreshold = typeof t?.value === 'number' ? t.value : 1;
        const e = (p.values || []).find((v) => v.key === 'gooseThinkingEffort');
        state.thinkingEffort = typeof e?.value === 'string' ? e.value : 'off';
        renderHeader();
      })
      .catch(() => {});
    renderComposerState();
    renderHeader();

    const hash = decodeURIComponent(location.hash || '');
    if (hash.startsWith('#/ayarlar')) {
      openSettings();
    } else if (hash.startsWith('#/s/')) {
      const id = hash.slice(4);
      const item = state.sessions.find((x) => x.sessionId === id);
      openSession(id, item ? item.cwd : state.app?.cwd);
    }
    setInterval(() => {
      if (!state.settingsOpen) refreshSessions();
    }, 20000);
  }

  boot();
})();
