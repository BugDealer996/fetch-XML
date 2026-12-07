/* FetchXML content script — auto-captures user actions on every website.
   No user interaction is required: events are emitted as they happen. */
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
    if (!settings.enabled) return;
    const event = {
      id: 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      type: String(type || 'action').slice(0, 32),
      source: String(source || 'web').slice(0, 32),
      at: new Date().toISOString(),
      url: location.href,
      title: document.title || '',
      target: target && typeof target === 'object' ? target : {},
      detail: String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 4000),
      role: (extra && extra.role) ? String(extra.role).slice(0, 16) : ''
    };
    try {
      const result = chrome.runtime.sendMessage({ type: 'fx:event', event });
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

  /* ---------- clicks ---------- */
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

  /* ---------- typing / form changes ---------- */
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

  /* ---------- navigation (including SPA route changes) ---------- */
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

  /* ---------- DeepSeek conversations (from the SOE-CW2 coursework) ---------- */
  if (/chat\.deepseek\.com/i.test(location.hostname)) installDeepSeekCapture();

  function installDeepSeekCapture() {
    const STATUS_RE = /^(正在搜索|搜索中|搜索到|已搜索|已找到|引用|正在思考|思考中|思考过程|深度思考|已深度思考|正在生成|生成中|正在分析|分析中|联网搜索|智能搜索|搜索网页|正在读取|读取中|正在查询|查询中|正在打开|阅读中)|^\d+\s*(个网页|篇资料|条结果|个来源)|\b(Searching|Thinking|Thought for|Sources|References|Search results)\b/i;

    function cleanText(text) {
      return String(text || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }
    function stripStatus(text) {
      return cleanText(text).split('\n').map((l) => l.trim())
        .filter((l) => l && !STATUS_RE.test(l)).join('\n').trim();
    }
    function fingerprint(text) {
      let h = 0;
      for (let i = 0; i < text.length; i += 1) h = ((h << 5) - h + text.charCodeAt(i)) | 0;
      return String(h);
    }
    function getTurns() {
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
    }
    function turnKey(turn, index) {
      return turn.getAttribute('data-virtual-list-item-key') ||
        ('i' + index + '-' + fingerprint((turn.innerText || turn.textContent || '').slice(0, 60)));
    }
    function extractTurn(turn) {
      const isAssistant = !!turn.querySelector('.ds-markdown');
      const clone = turn.cloneNode(true);
      clone.querySelectorAll('.ds-think-content, [class*="think-content"], [class*="Thinking"], button, [role="button"], svg')
        .forEach((n) => n.remove());
      if (isAssistant) {
        const marks = Array.from(clone.querySelectorAll('.ds-markdown'));
        const deepest = marks.filter((m) => !marks.some((o) => o !== m && m.contains(o)));
        const text = cleanText(deepest.map((m) => m.innerText || m.textContent).join('\n'));
        return text ? { role: 'assistant', text } : null;
      }
      const text = stripStatus(clone.innerText || clone.textContent);
      return text ? { role: 'user', text } : null;
    }

    const seen = new Set();
    let timer = null;
    function capture() {
      if (!settings.enabled || !settings.captureMessages) return;
      getTurns().forEach((turn, index) => {
        const key = turnKey(turn, index);
        if (seen.has(key)) return;
        const msg = extractTurn(turn);
        if (!msg) return;
        seen.add(key);
        emit('message', msg.text, { tag: 'message', text: msg.role }, 'deepseek', { role: msg.role });
      });
    }
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(capture, 300);
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    setTimeout(capture, 800);
  }
})();
