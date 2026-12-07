/* FetchXML content script — auto-captures user actions on every website and
   AI conversations on mainstream chat platforms. No manual clicks needed. */
(() => {
  if (window.__fxLoaded) return;
  window.__fxLoaded = true;

  const SETTINGS_KEY = 'fx_settings';
  let settings = { enabled: true, captureInputs: true, captureMessages: true };

  try {
    chrome.storage.local.get(SETTINGS_KEY, (data) => {
      if (data && data[SETTINGS_KEY]) settings = Object.assign(settings, data[SETTINGS_KEY]);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[SETTINGS_KEY] && changes[SETTINGS_KEY].newValue) {
        settings = Object.assign(settings, changes[SETTINGS_KEY].newValue);
      }
    });
  } catch (e) { /* storage unavailable — capture still works with defaults */ }

  function emit(type, detail, target, source, extra) {
    if (!settings.enabled) return '';
    const id = 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const event = {
      id,
      type: String(type || 'action').slice(0, 32),
      source: String(source || 'web').slice(0, 32),
      at: new Date().toISOString(),
      url: location.href,
      title: document.title || '',
      target: target && typeof target === 'object' ? target : {},
      detail: (extra && extra.preserveWhitespace
        ? cleanText(detail)
        : String(detail || '').replace(/\s+/g, ' ').trim()).slice(0, 4000),
      role: (extra && extra.role) ? String(extra.role).slice(0, 16) : ''
    };
    try {
      const result = chrome.runtime.sendMessage({ type: 'fx:event', event });
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (e) { /* extension context closed */ }
    return id;
  }

  function updateDetail(id, detail) {
    if (!id) return;
    try {
      const result = chrome.runtime.sendMessage({ type: 'fx:update', id, detail: String(detail || '').slice(0, 4000) });
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (e) { /* extension context closed */ }
  }

  function describe(el) {
    if (!el || el.nodeType !== 1) return {};
    const tag = el.tagName.toLowerCase();
    let text = '';
    if (el instanceof HTMLInputElement) text = el.value || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
    else text = el.innerText || el.textContent || '';
    if (!text) text = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || '';
    return {
      tag,
      id: el.id || '',
      name: el.getAttribute('name') || '',
      aria: el.getAttribute('aria-label') || '',
      text: String(text).replace(/\s+/g, ' ').trim().slice(0, 160)
    };
  }

  function isSensitive(el) {
    if (!el || el.nodeType !== 1) return false;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (['password', 'email', 'tel', 'credit-card'].indexOf(type) >= 0) return true;
    const marker = ((el.getAttribute('name') || '') + ' ' + (el.id || '') + ' ' +
      (el.getAttribute('autocomplete') || '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase();
    return /pass|pwd|secret|token|card|cvv|email|phone|mobile|密码|手机/.test(marker);
  }

  /* ---------- generic browsing actions ---------- */
  document.addEventListener('click', (event) => {
    if (!settings.enabled) return;
    const el = event.target && event.target.closest
      ? event.target.closest('button,a,input,select,textarea,[role="button"],[onclick],label,summary')
      : null;
    const node = el || event.target;
    const info = describe(node);
    const href = node && node.getAttribute ? node.getAttribute('href') || '' : '';
    const detail = info.text || info.aria || (href ? 'Link → ' + href.slice(0, 120) : '') || info.tag;
    emit('click', detail, info);
  }, true);

  const inputTimers = new WeakMap();
  function queueInput(el) {
    if (!settings.enabled || !settings.captureInputs) return;
    const previous = inputTimers.get(el);
    if (previous) clearTimeout(previous);
    inputTimers.set(el, setTimeout(() => {
      inputTimers.delete(el);
      const info = describe(el);
      const value = isSensitive(el) ? '•••••• (hidden for privacy)' : String(el.value || '').slice(0, 300);
      const label = info.aria || info.name || info.id || el.getAttribute('placeholder') || info.tag;
      emit('input', label + ' = ' + value, info);
    }, 650));
  }
  document.addEventListener('input', (event) => {
    const el = event.target;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) queueInput(el);
  }, true);
  document.addEventListener('change', (event) => {
    const el = event.target;
    if (el && (el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio')) {
      const info = describe(el);
      const value = el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : String(el.value || '');
      emit('change', (info.aria || info.name || info.id || info.tag) + ' = ' + value.slice(0, 200), info);
    }
  }, true);
  document.addEventListener('submit', (event) => {
    const form = event.target;
    const info = describe(form);
    emit('submit', info.id || info.name || info.text || 'form', info);
  }, true);

  let lastNav = '';
  function navigate(reason) {
    const key = location.href + '|' + reason;
    if (key === lastNav) return;
    lastNav = key;
    emit('navigate', reason + ': ' + location.href, { tag: 'page', text: document.title || '' });
  }
  const originalPush = history.pushState;
  const originalReplace = history.replaceState;
  history.pushState = function () {
    const result = originalPush.apply(this, arguments);
    setTimeout(() => navigate('pushState'), 0);
    return result;
  };
  history.replaceState = function () {
    const result = originalReplace.apply(this, arguments);
    setTimeout(() => navigate('replaceState'), 0);
    return result;
  };
  window.addEventListener('popstate', () => navigate('popstate'));
  window.addEventListener('hashchange', () => navigate('hashchange'));
  setTimeout(() => navigate('page-load'), 0);

  /* ------------------------------------------------------------------ */
  /*  AI conversation adapters — hybrid: dedicated selectors for major   */
  /*  platforms + a heuristic fallback for any other chat application.   */
  /* ------------------------------------------------------------------ */

  const STATUS_RE = /^(正在搜索|搜索中|搜索到|已搜索|已找到|引用|正在思考|思考中|思考过程|深度思考|已深度思考|正在生成|生成中|正在分析|分析中|正在读取|正在查询|正在打开|阅读中|Let me|Searching|Thinking|Thought for|Sources|References|Search results|Analyzing|Reading|Generating|Looking up|I'll (?:search|check)|根据搜索|以下是|回答如下)|\d+\s*(个网页|篇资料|条结果|个来源|sources?|results?)\b/i;

  function cleanText(text) {
    return String(text || '').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ')
      .replace(/\n{3,}/g, '\n\n').trim();
  }
  function stripStatus(text) {
    return cleanText(text).split('\n').map((l) => l.trim())
      .filter((l) => l && !STATUS_RE.test(l)).join('\n').trim();
  }
  function cloneWithoutNoise(turn) {
    const clone = turn.cloneNode(true);
    clone.querySelectorAll('button,[role="button"],svg,video,audio,iframe,script,style,nav,form,' +
      '[class*="think-content"],[class*="thinking"],[class*="tool-call"],[data-testid*="tool"],' +
      '[class*="action"],[class*="button"],[aria-label*="copy" i]').forEach((n) => n.remove());
    return clone;
  }
  function deepest(nodes) {
    return nodes.filter((n) => !nodes.some((o) => o !== n && o.contains(n)));
  }
  function queryDeep(root, selectors) {
    for (const sel of selectors) {
      try {
        const found = Array.from(root.querySelectorAll(sel));
        if (found.length) return deepest(found);
      } catch (e) { /* invalid selector for this browser */ }
    }
    return [];
  }
  function roleFromAttrs(el) {
    const s = ((el.getAttribute('data-message-author-role') || '') + ' ' +
      (el.getAttribute('data-role') || '') + ' ' + (el.getAttribute('role') || '') + ' ' +
      (el.getAttribute('data-testid') || '') + ' ' + (el.className && typeof el.className === 'string' ? el.className : '')).toLowerCase();
    if (/assistant|bot|model|gpt|ai-?msg|answer|response|claude|gemini|深思考/.test(s)) return 'assistant';
    if (/user|human|self|提问|用户/.test(s)) return 'user';
    return '';
  }
  function roleFromLabel(el) {
    const label = (el.getAttribute('aria-label') || el.getAttribute('title') || '').toLowerCase();
    if (/assistant|bot|ai/.test(label)) return 'assistant';
    if (/user|you|human/.test(label)) return 'user';
    return '';
  }

  const TEXT_USER = ['.whitespace-pre-wrap', '.text-message', '[class*="user-text"]', '[class*="message-text"]', '[class*="query-text"]'];
  const TEXT_ASSISTANT = ['.markdown', '[class*="markdown"]', '.whitespace-pre-wrap', '[class*="response-content"]', '[class*="message-text"]', '[class*="answer"]', '[class*="content"]'];

  /* Each adapter: source id, hostname match, turn selector, optional role
     override, and text selectors per role. */
  const ADAPTERS = [
    {
      id: 'chatgpt', name: 'ChatGPT',
      match: /(^|\.)chatgpt\.com$|(^|\.)openai\.com$/i,
      turns: () => Array.from(document.querySelectorAll('[data-message-author-role]')),
      role: (el) => el.getAttribute('data-message-author-role') === 'user' ? 'user' : 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'deepseek', name: 'DeepSeek',
      match: /(^|\.)deepseek\.com$/i,
      turns: () => {
        const visible = document.querySelector('.ds-virtual-list-visible-items');
        if (visible) {
          const kids = Array.from(visible.children).filter((el) =>
            el.matches('.ds-message, [data-testid="message_content"]') ||
            el.querySelector('.ds-message, .ds-markdown, [data-testid="message_content"]'));
          if (kids.length) return kids;
        }
        const keyed = Array.from(document.querySelectorAll('[data-virtual-list-item-key]'));
        if (keyed.length) return keyed;
        return Array.from(document.querySelectorAll('.ds-message, [data-testid="message_content"]'));
      },
      role: (el) => el.querySelector('.ds-markdown') ? 'assistant' : 'user',
      text: (clone) => queryDeep(clone, ['.ds-markdown', '[class*="markdown"]', '[class*="message-content"]', '[data-testid="message_content"]'])
    },
    {
      id: 'gemini', name: 'Gemini',
      match: /(^|\.)gemini\.google\.com$|(^|\.)bard\.google\.com$/i,
      turns: () => Array.from(document.querySelectorAll('user-query, model-response, [data-test-id="user-query"], [data-test-id="model-response"], [class*="query"], [class*="response"]'))
        .filter((el) => /user-query|query/i.test(el.tagName + ' ' + (el.className || '')) || /model-response|response/i.test(el.tagName + ' ' + (el.className || ''))),
      role: (el) => /user-query|query/i.test(el.tagName + ' ' + (typeof el.className === 'string' ? el.className : '')) ? 'user' : 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? ['.query-text', '[class*="query-text"]', '[class*="input"]'] : ['.message-text', '.response-content', '[class*="response"]', '[class*="markdown"]'])
    },
    {
      id: 'claude', name: 'Claude',
      match: /(^|\.)claude\.ai$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid="user-message"], [data-testid="assistant-message"], [class*="user-message"], [class*="assistant-message"], [class*="font-claude-response"]')),
      role: (el) => /user/i.test((el.getAttribute('data-testid') || '') + ' ' + (typeof el.className === 'string' ? el.className : '')) ? 'user' : 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'assistant' ? ['[class*="font-claude-response"]', '[class*="markdown"]', '[class*="response"]'] : TEXT_USER)
    },
    {
      id: 'copilot', name: 'Microsoft Copilot',
      match: /(^|\.)copilot\.microsoft\.com$|(^|\.)bing\.com$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid="chat-turn-container"], [class*="user-message"], [class*="bot-message"], [class*="assistant-message"]')),
      role: (el) => /user/i.test((el.getAttribute('data-testid') || '') + ' ' + (typeof el.className === 'string' ? el.className : '')) ? 'user' : 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'doubao', name: '豆包',
      match: /(^|\.)doubao\.com$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid*="message"], [class*="message-item"], [class*="chat-item"]')),
      role: (el) => roleFromAttrs(el) || 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'qianwen', name: '通义千问',
      match: /(^|\.)qianwen\.com$|(^|\.)tongyi\.aliyun\.com$|(^|\.)chat\.qwen\.ai$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid*="message"], [class*="message-row"], [class*="message-item"]')),
      role: (el) => roleFromAttrs(el) || 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'kimi', name: 'Kimi',
      match: /(^|\.)kimi\.com$|(^|\.)kimi\.moonshot\.cn$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid*="message"], [class*="message-item"], [class*="msg-item"]')),
      role: (el) => roleFromAttrs(el) || 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'yiyan', name: '文心一言',
      match: /(^|\.)yiyan\.baidu\.com$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid*="message"], [class*="message-row"], [class*="message-item"]')),
      role: (el) => roleFromAttrs(el) || 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'grok', name: 'Grok',
      match: /(^|\.)grok\.com$|(^|\.)x\.com$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid*="message"], [class*="message"]')),
      role: (el) => roleFromAttrs(el) || 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'perplexity', name: 'Perplexity',
      match: /(^|\.)perplexity\.ai$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid*="message"], [class*="message"]')),
      role: (el) => roleFromAttrs(el) || 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'glm', name: '智谱清言',
      match: /(^|\.)chatglm\.cn$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid*="message"], [class*="message-item"]')),
      role: (el) => roleFromAttrs(el) || 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    },
    {
      id: 'spark', name: '讯飞星火',
      match: /(^|\.)xinghuo\.xfyun\.cn$/i,
      turns: () => Array.from(document.querySelectorAll('[data-testid*="message"], [class*="message-item"]')),
      role: (el) => roleFromAttrs(el) || 'assistant',
      text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
    }
  ];

  /* Heuristic fallback: any page whose URL looks like a chat app and which
     exposes message-like containers with recognizable user/assistant roles. */
  const GENERIC = {
    id: 'ai-chat', name: 'AI chat',
    match: () => true,
    turns: () => Array.from(document.querySelectorAll(
      '[data-message-author-role],[data-role="user"],[data-role="assistant"],' +
      '[data-testid*="user-message"],[data-testid*="assistant-message"],' +
      '[class*="user-message"],[class*="assistant-message"],[class*="chat-message"],' +
      '[class*="message-item"],[class*="conversation-turn"]'
    )),
    role: (el) => roleFromAttrs(el) || roleFromLabel(el) || 'assistant',
    text: (clone, role) => queryDeep(clone, role === 'user' ? TEXT_USER : TEXT_ASSISTANT)
  };

  const host = location.hostname || '';
  const ADAPTER = ADAPTERS.find((a) => a.match.test(host)) || GENERIC;
  const isGeneric = ADAPTER === GENERIC;
  const looksLikeChat = /chat|ai|assistant|bot|对话|智能/i.test(location.pathname + ' ' + host) ||
    !!document.querySelector('textarea,[contenteditable="true"]');

  const turnState = new Map();
  let captureTimer = null;

  function fingerprint(text) {
    let h = 0;
    for (let i = 0; i < text.length; i += 1) h = ((h << 5) - h + text.charCodeAt(i)) | 0;
    return String(h);
  }
  function turnKey(el, index) {
    return el.getAttribute('data-virtual-list-item-key') ||
      el.getAttribute('data-message-id') || el.getAttribute('data-testid') ||
      (ADAPTER.id + ':' + index + ':' + fingerprint((el.innerText || el.textContent || '').slice(0, 60)));
  }
  function extractTurn(turn) {
    const role = ADAPTER.role(turn) || 'assistant';
    const clone = cloneWithoutNoise(turn);
    const parts = ADAPTER.text(clone, role);
    let text = parts.length
      ? parts.map((n) => n.innerText || n.textContent || '').join('\n')
      : (clone.innerText || clone.textContent || '');
    text = stripStatus(text);
    if (ADAPTER.id === 'deepseek' && role === 'user') text = stripStatus(text);
    return text ? { role, text } : null;
  }

  function capture() {
    if (!settings.enabled || !settings.captureMessages) return;
    if (isGeneric && !looksLikeChat) return;
    const turns = deepest(ADAPTER.turns().filter((el) => el && el.nodeType === 1));
    if (!turns.length) return;
    turns.forEach((turn, index) => {
      const key = turnKey(turn, index);
      const msg = extractTurn(turn);
      if (!msg) return;
      const prev = turnState.get(key);
      if (!prev) {
        const id = emit('message', msg.text, { tag: 'message', text: msg.role }, ADAPTER.id, { role: msg.role, preserveWhitespace: true });
        if (id) turnState.set(key, { id, text: msg.text, at: Date.now() });
        return;
      }
      if (prev.text === msg.text) return;
      /* Streaming response: update the existing event instead of creating a
         new one, but throttle so the storage write is not done per token. */
      const delta = Math.abs(msg.text.length - prev.text.length);
      if (delta >= 8 || Date.now() - prev.at > 1200) {
        updateDetail(prev.id, msg.text);
        prev.text = msg.text;
        prev.at = Date.now();
      }
    });
  }

  function scheduleCapture() {
    clearTimeout(captureTimer);
    captureTimer = setTimeout(capture, 320);
  }
  new MutationObserver(scheduleCapture).observe(document.documentElement, {
    childList: true, subtree: true, characterData: true
  });
  setTimeout(capture, 900);
})();
