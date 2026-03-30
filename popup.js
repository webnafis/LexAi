// LexAI Popup Script

async function init() {
  const result = await chrome.storage.local.get(['lexai_api_key', 'lexai_language', 'lexai_saved']);
  const apiKey = result.lexai_api_key || '';
  const language = result.lexai_language || 'Bengali';
  const saved = result.lexai_saved || [];
  const now = Date.now();
  const validSaved = saved.filter(i => !i.expiresAt || i.expiresAt > now);

  // Status
  const dot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const configCard = document.getElementById('config-card');

  if (!apiKey) {
    dot.className = 'status-dot warn';
    statusText.textContent = 'Not configured';
    configCard.style.display = 'flex';
  } else {
    dot.className = 'status-dot ready';
    statusText.textContent = 'Ready';
    configCard.style.display = 'none';
  }

  // Language
  document.getElementById('current-lang').textContent = language;

  // Stats
  document.getElementById('stat-saved').textContent = validSaved.length;
  const soonExpiring = validSaved.filter(i => i.expiresAt && i.expiresAt < now + 3 * 24 * 60 * 60 * 1000).length;
  document.getElementById('stat-expiring').textContent = soonExpiring;

  // Buttons
  document.getElementById('btn-settings').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  document.getElementById('btn-saved').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('saved.html') });
    window.close();
  });
}

init();
