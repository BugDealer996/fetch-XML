/* FetchXML side panel — bilingual, live-updating activity feed and XML export. */
(() => {
  const uiLang = (chrome.i18n && chrome.i18n.getUILanguage ? chrome.i18n.getUILanguage() : navigator.language || 'en').toLowerCase();
  const zh = uiLang.indexOf('zh') === 0;
  const locale = zh ? 'zh-CN' : 'en-US';

  const STRINGS = {
    en: {
      tagline: 'Auto capture · XML export', statusLabel: 'Capture status', live: 'LIVE', paused: 'PAUSED',
      capturingTitle: 'Capturing automatically', capturingSub: 'No clicks needed. Your actions appear below in real time.',
      pausedTitle: 'Capture paused', pausedSub: 'Turn the switch on to resume automatic capture.',
      events: 'Events', sites: 'Sites', today: 'Today', all: 'All', clicks: 'Clicks', inputs: 'Inputs', chats: 'Chats',
      platform: 'Platform', allPlatforms: 'All platforms', activity: 'Live activity', exportXml: 'Export XML', clear: 'Clear',
      emptyTitle: 'Waiting for your first action', emptySub: 'Browse any website or chat with an AI assistant. Events appear here instantly.',
      filterEmpty: 'No events of this type yet', filterEmptySub: 'Try another filter or keep browsing.',
      click: 'Click', input: 'Input', change: 'Change', submit: 'Submit', navigate: 'Navigation', message: 'Message',
      web: 'Website', you: 'You', assistant: 'Assistant',
      chatgpt: 'ChatGPT', deepseek: 'DeepSeek', gemini: 'Gemini', claude: 'Claude', copilot: 'Copilot',
      doubao: 'Doubao', qianwen: 'Qwen', kimi: 'Kimi', yiyan: 'ERNIE Bot', grok: 'Grok',
      perplexity: 'Perplexity', glm: 'Zhipu GLM', spark: 'Spark', aiChat: 'AI chat',
      confirmClear: 'Clear all captured events? This cannot be undone.',
      toggleLabel: 'Toggle automatic capture'
    },
    zh: {
      tagline: '自动捕获 · 导出 XML', statusLabel: '捕获状态', live: '实时捕获中', paused: '已暂停',
      capturingTitle: '正在自动捕获', capturingSub: '无需任何点击，你的操作会实时显示在下方。',
      pausedTitle: '捕获已暂停', pausedSub: '打开开关即可恢复自动捕获。',
      events: '事件数', sites: '网站数', today: '今日', all: '全部', clicks: '点击', inputs: '输入', chats: '对话',
      platform: '平台', allPlatforms: '全部平台', activity: '实时动态', exportXml: '导出 XML', clear: '清空',
      emptyTitle: '等待你的第一个操作', emptySub: '浏览任意网页或与 AI 助手对话，事件会即时出现在这里。',
      filterEmpty: '暂无此类事件', filterEmptySub: '试试其他筛选，或继续浏览网页。',
      click: '点击', input: '输入', change: '更改', submit: '提交', navigate: '页面跳转', message: '消息',
      web: '网页', you: '你', assistant: '助手',
      chatgpt: 'ChatGPT', deepseek: 'DeepSeek', gemini: 'Gemini', claude: 'Claude', copilot: 'Copilot',
      doubao: '豆包', qianwen: '通义千问', kimi: 'Kimi', yiyan: '文心一言', grok: 'Grok',
      perplexity: 'Perplexity', glm: '智谱清言', spark: '讯飞星火', aiChat: 'AI 对话',
      confirmClear: '确定清空所有捕获的事件吗？此操作不可撤销。',
      toggleLabel: '切换自动捕获'
    }
  };
  const t = (key) => (zh ? STRINGS.zh : STRINGS.en)[key] || key;

  document.documentElement.lang = locale;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelector('.switch input').setAttribute('aria-label', t('toggleLabel'));

  const feedEl = document.getElementById('feed');
  const countEl = document.getElementById('feed-count');
  const statEvents = document.getElementById('stat-events');
  const statSites = document.getElementById('stat-sites');
  const statToday = document.getElementById('stat-today');
  const statusPill = document.getElementById('status-pill');
  const statusText = document.getElementById('status-text');
  const heroTitle = document.getElementById('hero-title');
  const heroSub = document.getElementById('hero-sub');
  const toggle = document.getElementById('toggle');
  const exportBtn = document.getElementById('export');
  const clearBtn = document.getElementById('clear');
  const platformSel = document.getElementById('platform');

  const PLATFORMS = ['chatgpt', 'deepseek', 'gemini', 'claude', 'copilot', 'doubao',
    'qianwen', 'kimi', 'yiyan', 'grok', 'perplexity', 'glm', 'spark', 'ai-chat'];
  function sourceLabel(source) {
    if (source === 'web' || !source) return t('web');
    if (source === 'ai-chat') return t('aiChat');
    return t(source) || source || t('web');
  }
  PLATFORMS.forEach((p) => {
    const option = document.createElement('option');
    option.value = p;
    option.textContent = sourceLabel(p);
    platformSel.appendChild(option);
  });

  const ICONS = {
    click: '<path d="M5 3l14 9-6 1-3 6z" fill="currentColor"/>',
    input: '<path d="M4 17h16M6 13l8-8 3 3-8 8H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    change: '<path d="M4 12h6m4 0h6M10 7v10M14 7v10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    submit: '<path d="M4 12l16-8-6 16-3-7z" fill="currentColor"/>',
    navigate: '<path d="M5 12h14m0 0-6-6m6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    message: '<path d="M4 5h16v10H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'
  };

  let events = [];
  let enabled = true;
  let filter = 'all';
  let platform = 'all';
  const seen = new Set();
  let firstRender = true;

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  }
  function hostOf(url) {
    try { return new URL(url).hostname; } catch (e) { return ''; }
  }
  function timeOf(at) {
    try { return new Date(at).toLocaleTimeString(locale, { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
    catch (e) { return ''; }
  }
  function typeLabel(event) {
    if (event.type === 'message') return event.role === 'assistant' ? t('assistant') : t('you');
    return t(event.type) || event.type;
  }
  function matches(event) {
    if (platform !== 'all' && event.source !== platform) return false;
    if (filter === 'all') return true;
    if (filter === 'click') return event.type === 'click' || event.type === 'submit';
    if (filter === 'input') return event.type === 'input' || event.type === 'change';
    return event.type === 'message';
  }

  function renderStatus() {
    toggle.checked = enabled;
    statusPill.classList.toggle('paused', !enabled);
    statusText.textContent = enabled ? t('live') : t('paused');
    heroTitle.textContent = enabled ? t('capturingTitle') : t('pausedTitle');
    heroSub.textContent = enabled ? t('capturingSub') : t('pausedSub');
  }

  function render() {
    renderStatus();
    const shown = events.filter(matches).slice().reverse();
    const today = new Date().toDateString();
    const hosts = new Set(events.map((e) => hostOf(e.url)).filter(Boolean));
    const todayCount = events.filter((e) => {
      try { return new Date(e.at).toDateString() === today; } catch (err) { return false; }
    }).length;
    statEvents.textContent = String(events.length);
    statSites.textContent = String(hosts.size);
    statToday.textContent = String(todayCount);
    countEl.textContent = String(shown.length);
    exportBtn.disabled = events.length === 0;

    if (!shown.length) {
      feedEl.innerHTML = '<div class="empty">' +
        '<svg class="wave" viewBox="0 0 64 64" aria-hidden="true">' +
        '<path d="M8 38 Q20 22 32 38 T56 38" fill="none" stroke="#1769E0" stroke-width="5" stroke-linecap="round"/></svg>' +
        '<b>' + escapeHtml(events.length ? t('filterEmpty') : t('emptyTitle')) + '</b>' +
        '<span>' + escapeHtml(events.length ? t('filterEmptySub') : t('emptySub')) + '</span></div>';
    } else {
      feedEl.innerHTML = shown.map((e) => {
        const isNew = !firstRender && !seen.has(e.id);
        seen.add(e.id);
        const icon = ICONS[e.type] || ICONS.click;
        const cls = e.type === 'message' ? 'message' : (e.type === 'navigate' ? 'navigate' :
          (e.type === 'input' || e.type === 'change' ? 'input' : (e.type === 'submit' ? 'submit' : 'click')));
        return '<div class="item' + (isNew ? ' enter' : '') + '">' +
          '<span class="ico ' + cls + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + icon + '</svg></span>' +
          '<div class="body"><div class="line"><b>' + escapeHtml(typeLabel(e)) + '</b><time>' + escapeHtml(timeOf(e.at)) + '</time></div>' +
          '<p class="detail">' + escapeHtml(e.detail || e.target.text || '') + '</p>' +
          '<div class="meta">' + escapeHtml(hostOf(e.url)) + ' · ' + escapeHtml(sourceLabel(e.source)) + '</div></div></div>';
      }).join('');
    }
    firstRender = false;
  }

  async function loadState() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'fx:state' });
      if (res && res.ok) {
        events = res.events || [];
        enabled = res.settings ? res.settings.enabled !== false : true;
      }
    } catch (e) { /* panel opening before service worker is ready */ }
    render();
  }

  let pending = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (!changes.fx_events && !changes.fx_settings) return;
    clearTimeout(pending);
    pending = setTimeout(loadState, 90);
  });

  toggle.addEventListener('change', async () => {
    enabled = toggle.checked;
    renderStatus();
    try { await chrome.runtime.sendMessage({ type: 'fx:set-enabled', enabled }); } catch (e) { /* noop */ }
  });

  document.querySelectorAll('.filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      filter = btn.dataset.filter;
      document.querySelectorAll('.filter').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      render();
    });
  });

  platformSel.addEventListener('change', () => {
    platform = platformSel.value;
    render();
  });

  clearBtn.addEventListener('click', async () => {
    if (!events.length || !window.confirm(t('confirmClear'))) return;
    try { await chrome.runtime.sendMessage({ type: 'fx:clear' }); } catch (e) { /* noop */ }
    seen.clear();
    firstRender = true;
    await loadState();
  });

  function xmlEscape(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function buildXml() {
    const exported = new Date().toISOString();
    const lines = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<capture exported="' + xmlEscape(exported) + '" generator="FetchXML 1.1" locale="' + xmlEscape(locale) + '">',
      '  <metadata>',
      '    <count>' + events.length + '</count>',
      '    <source>Browser auto-capture</source>',
      '  </metadata>',
      '  <events>'];
    events.forEach((e) => {
      const attrs = ' id="' + xmlEscape(e.id) + '" type="' + xmlEscape(e.type) + '" source="' + xmlEscape(e.source) +
        '" at="' + xmlEscape(e.at) + '" url="' + xmlEscape(e.url) + '"';
      lines.push('    <event' + attrs + (e.role ? ' role="' + xmlEscape(e.role) + '"' : '') + '>');
      const target = e.target || {};
      lines.push('      <target tag="' + xmlEscape(target.tag) + '" id="' + xmlEscape(target.id) +
        '" name="' + xmlEscape(target.name) + '" text="' + xmlEscape(target.text) + '"/>');
      lines.push('      <detail>' + xmlEscape(e.detail) + '</detail>');
      lines.push('    </event>');
    });
    lines.push('  </events>', '</capture>');
    return lines.join('\n');
  }
  exportBtn.addEventListener('click', () => {
    if (!events.length) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const blob = new Blob([buildXml()], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fetchxml-capture-' + stamp + '.xml';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  try { chrome.runtime.sendMessage({ type: 'fx:panel-open' }).catch(() => {}); } catch (e) { /* noop */ }
  loadState();
})();
