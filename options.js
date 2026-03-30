// LexAI Options Script

const KEYS = {
  API_KEY: 'lexai_api_key',
  LANGUAGE: 'lexai_language',
  MODEL: 'lexai_model',
  SHOW_ENGLISH: 'lexai_show_english',
  AUTO_ANALYZE: 'lexai_auto_analyze',
  DEFAULT_TAB: 'lexai_default_tab',
  DEFAULT_EXPIRY: 'lexai_default_expiry',
  SAVED: 'lexai_saved'
};

async function loadSettings() {
  const result = await chrome.storage.local.get(Object.values(KEYS));

  document.getElementById('api-key-input').value = result[KEYS.API_KEY] || '';
  document.getElementById('model-select').value = result[KEYS.MODEL] || 'gemini-2.5-flash';
  document.getElementById('language-select').value = result[KEYS.LANGUAGE] || 'Bengali';
  document.getElementById('show-english-toggle').checked = result[KEYS.SHOW_ENGLISH] ?? false;
  document.getElementById('auto-analyze-toggle').checked = result[KEYS.AUTO_ANALYZE] ?? false;
  document.getElementById('default-tab-select').value = result[KEYS.DEFAULT_TAB] || 'word';
  document.getElementById('default-expiry-select').value = result[KEYS.DEFAULT_EXPIRY] || '0';

  updateDataStats(result[KEYS.SAVED] || []);
}

function updateDataStats(saved) {
  const now = Date.now();
  const valid = saved.filter(i => !i.expiresAt || i.expiresAt > now);
  const expired = saved.length - valid.length;
  const expiringSoon = valid.filter(i => i.expiresAt && i.expiresAt < now + 7 * 24 * 60 * 60 * 1000);

  document.getElementById('data-stats').innerHTML =
    `<strong>${valid.length}</strong> saved words · <strong>${expired}</strong> expired · <strong>${expiringSoon.length}</strong> expiring within 7 days`;
}

async function saveSettings() {
  const apiKey = document.getElementById('api-key-input').value.trim();
  const model = document.getElementById('model-select').value;
  const language = document.getElementById('language-select').value;
  const showEnglish = document.getElementById('show-english-toggle').checked;
  const autoAnalyze = document.getElementById('auto-analyze-toggle').checked;
  const defaultTab = document.getElementById('default-tab-select').value;
  const defaultExpiry = document.getElementById('default-expiry-select').value;

  await chrome.storage.local.set({
    [KEYS.API_KEY]: apiKey,
    [KEYS.MODEL]: model,
    [KEYS.LANGUAGE]: language,
    [KEYS.SHOW_ENGLISH]: showEnglish,
    [KEYS.AUTO_ANALYZE]: autoAnalyze,
    [KEYS.DEFAULT_TAB]: defaultTab,
    [KEYS.DEFAULT_EXPIRY]: defaultExpiry
  });

  showSaveStatus('✓ Settings saved', 'success');
}

function showSaveStatus(msg, type) {
  const el = document.getElementById('save-status');
  el.textContent = msg;
  el.className = `save-status ${type}`;
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 3000);
}

async function testApiConnection() {
  const apiKey = document.getElementById('api-key-input').value.trim();
  const model = document.getElementById('model-select').value;

  if (!apiKey) {
    showTestResult('Please enter an API key first', 'error');
    return;
  }

  const btn = document.getElementById('test-api-btn');
  btn.textContent = '⏳ Testing...';
  btn.disabled = true;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Say "Hello" in Bengali in 3 words max.' }] }],
        generationConfig: { maxOutputTokens: 50 }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data?.error?.message || `HTTP ${response.status}`);
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response';
    showTestResult(`✓ Connected! Test response: "${text.trim()}"`, 'success');
  } catch (err) {
    showTestResult(`✕ Connection failed: ${err.message}`, 'error');
  } finally {
    btn.innerHTML = '<span class="test-btn-icon">⚡</span> Test Connection';
    btn.disabled = false;
  }
}

function showTestResult(msg, type) {
  const el = document.getElementById('test-result');
  el.textContent = msg;
  el.className = `test-result ${type}`;
  el.style.display = 'block';
}

async function clearExpired() {
  if (!confirm('Clear all expired saved words?')) return;
  const result = await chrome.storage.local.get(KEYS.SAVED);
  const saved = result[KEYS.SAVED] || [];
  const now = Date.now();
  const valid = saved.filter(i => !i.expiresAt || i.expiresAt > now);
  await chrome.storage.local.set({ [KEYS.SAVED]: valid });
  updateDataStats(valid);
  showSaveStatus(`✓ Cleared ${saved.length - valid.length} expired items`, 'success');
}

async function clearAll() {
  if (!confirm('⚠ This will permanently delete ALL saved words. Continue?')) return;
  await chrome.storage.local.set({ [KEYS.SAVED]: [] });
  updateDataStats([]);
  showSaveStatus('✓ All saved words cleared', 'success');
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
  loadSettings();

  document.getElementById('save-settings-btn').addEventListener('click', saveSettings);
  document.getElementById('test-api-btn').addEventListener('click', testApiConnection);
  document.getElementById('clear-expired-btn').addEventListener('click', clearExpired);
  document.getElementById('clear-all-btn').addEventListener('click', clearAll);

  // Toggle API key visibility
  const toggleBtn = document.getElementById('toggle-key-visibility');
  const keyInput = document.getElementById('api-key-input');
  toggleBtn.addEventListener('click', () => {
    if (keyInput.type === 'password') {
      keyInput.type = 'text';
      toggleBtn.textContent = '🙈';
    } else {
      keyInput.type = 'password';
      toggleBtn.textContent = '👁';
    }
  });

  // Save on Enter
  document.getElementById('api-key-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveSettings();
  });
});
