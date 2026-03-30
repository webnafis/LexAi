// LexAI Background Service Worker

// ─── Install / Update ──────────────────────────────────────────────
chrome.runtime.onInstalled.addListener((details) => {
  // Remove old context menus first to avoid duplicate errors on reload
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'lexai-translate',
      title: 'LexAI: Analyze "%s"',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: 'lexai-saved',
      title: 'LexAI: View Saved Words',
      contexts: ['all']
    });
  });

  // Set up hourly cleanup alarm
  chrome.alarms.create('cleanExpired', { periodInMinutes: 60 });

  cleanExpiredItems();
});

// Recreate context menus and re-inject content scripts when Chrome restarts
chrome.runtime.onStartup.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'lexai-translate',
      title: 'LexAI: Analyze "%s"',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: 'lexai-saved',
      title: 'LexAI: View Saved Words',
      contexts: ['all']
    });
  });

  // Re-inject into all already-open tabs — they miss auto-injection on Chrome restart
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (!tab.url) continue;
      if (tab.url.startsWith('chrome://') ||
          tab.url.startsWith('chrome-extension://') ||
          tab.url.startsWith('edge://') ||
          tab.url.startsWith('about:')) continue;
      chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ['content.css'] }).catch(() => {});
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).catch(() => {});
    }
  });
});

// ─── Context Menu Clicks ───────────────────────────────────────────
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !tab.id) return;

  if (info.menuItemId === 'lexai-translate' && info.selectionText) {
    chrome.tabs.sendMessage(tab.id, {
      action: 'openPanel',
      text: info.selectionText
    }).catch(() => {
      // Content script may not be injected on this page — try scripting API
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      }).then(() => {
        setTimeout(() => {
          chrome.tabs.sendMessage(tab.id, {
            action: 'openPanel',
            text: info.selectionText
          }).catch(() => {});
        }, 300);
      }).catch(() => {});
    });
  }

  if (info.menuItemId === 'lexai-saved') {
    chrome.tabs.create({ url: chrome.runtime.getURL('saved.html') });
  }
});

// ─── Alarm Handler ─────────────────────────────────────────────────
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'cleanExpired') {
    cleanExpiredItems();
  }
});

// ─── Message Handler ───────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'callGemini') {
    handleGeminiRequest(message.payload)
      .then(result => sendResponse({ success: true, data: result }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (message.action === 'saveWord') {
    saveWord(message.payload)
      .then(result => sendResponse({ success: true, data: result }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (message.action === 'getSaved') {
    getSavedWords()
      .then(words => sendResponse({ success: true, data: words }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (message.action === 'deleteWord') {
    deleteWord(message.id)
      .then(() => sendResponse({ success: true }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (message.action === 'openSaved') {
    chrome.tabs.create({ url: chrome.runtime.getURL('saved.html') });
    sendResponse({ success: true });
    return false;
  }

  if (message.action === 'openOptions') {
    chrome.runtime.openOptionsPage();
    sendResponse({ success: true });
    return false;
  }

  return false;
});

// ─── Gemini API ────────────────────────────────────────────────────
async function handleGeminiRequest({ apiKey, model, prompt }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 4096
      }
    })
  });

  if (!response.ok) {
    let errMsg = `API error: ${response.status}`;
    try {
      const errData = await response.json();
      errMsg = errData?.error?.message || errMsg;
    } catch (_) {}
    throw new Error(errMsg);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty response from Gemini');
  return text;
}

// ─── Storage Helpers ───────────────────────────────────────────────
async function saveWord(payload) {
  const storage = await chrome.storage.local.get('lexai_saved');
  const saved = storage.lexai_saved || [];

  const entry = {
    id: Date.now().toString(),
    word: payload.word,
    context: payload.context || '',
    meaning: payload.meaning,
    type: payload.type,
    language: payload.language,
    savedAt: Date.now(),
    expiresAt: payload.expiresAt || null,
    url: payload.url || '',
    pageTitle: payload.pageTitle || ''
  };

  saved.unshift(entry);
  await chrome.storage.local.set({ lexai_saved: saved });
  return entry;
}

async function getSavedWords() {
  const storage = await chrome.storage.local.get('lexai_saved');
  const saved = storage.lexai_saved || [];
  const now = Date.now();
  return saved.filter(item => !item.expiresAt || item.expiresAt > now);
}

async function deleteWord(id) {
  const storage = await chrome.storage.local.get('lexai_saved');
  const saved = (storage.lexai_saved || []).filter(item => item.id !== id);
  await chrome.storage.local.set({ lexai_saved: saved });
}

async function cleanExpiredItems() {
  try {
    const storage = await chrome.storage.local.get('lexai_saved');
    const saved = storage.lexai_saved || [];
    const now = Date.now();
    const cleaned = saved.filter(item => !item.expiresAt || item.expiresAt > now);
    if (cleaned.length !== saved.length) {
      await chrome.storage.local.set({ lexai_saved: cleaned });
    }
  } catch (_) {
    // Non-critical cleanup — silently ignore
  }
}
