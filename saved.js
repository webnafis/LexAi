// LexAI Saved Library Script

let allWords = [];
let pendingDeleteId = null;

async function loadWords() {
  const result = await chrome.storage.local.get('lexai_saved');
  const saved = result.lexai_saved || [];
  const now = Date.now();

  // Mark expired but don't remove (show them grayed)
  allWords = saved.map(item => ({
    ...item,
    isExpired: item.expiresAt && item.expiresAt <= now
  }));

  updateStats();
  renderWords(getFilteredWords());
}

function updateStats() {
  const now = Date.now();
  const valid = allWords.filter(w => !w.isExpired);
  const noExpiry = allWords.filter(w => !w.expiresAt && !w.isExpired);
  const expiringSoon = valid.filter(w => w.expiresAt && w.expiresAt < now + 7 * 24 * 60 * 60 * 1000);

  document.getElementById('total-count').textContent = valid.length;
  document.getElementById('no-expiry-count').textContent = noExpiry.length;
  document.getElementById('expiring-count').textContent = expiringSoon.length;
}

function getFilteredWords() {
  const query = document.getElementById('search-input').value.toLowerCase().trim();
  const typeFilter = document.getElementById('type-filter').value;
  const sort = document.getElementById('sort-select').value;

  let filtered = [...allWords];

  if (query) {
    filtered = filtered.filter(w =>
      w.word.toLowerCase().includes(query) ||
      w.meaning.toLowerCase().includes(query) ||
      (w.context || '').toLowerCase().includes(query)
    );
  }

  if (typeFilter) {
    filtered = filtered.filter(w => w.type === typeFilter);
  }

  // Sort
  switch (sort) {
    case 'newest':
      filtered.sort((a, b) => b.savedAt - a.savedAt);
      break;
    case 'oldest':
      filtered.sort((a, b) => a.savedAt - b.savedAt);
      break;
    case 'expiry':
      filtered.sort((a, b) => {
        if (!a.expiresAt && !b.expiresAt) return 0;
        if (!a.expiresAt) return 1;
        if (!b.expiresAt) return -1;
        return a.expiresAt - b.expiresAt;
      });
      break;
    case 'alpha':
      filtered.sort((a, b) => a.word.localeCompare(b.word));
      break;
  }

  return filtered;
}

function renderWords(words) {
  const grid = document.getElementById('words-grid');
  const loadingState = document.getElementById('loading-state');
  const emptyState = document.getElementById('empty-state');
  const noResultsState = document.getElementById('no-results-state');
  const searchInput = document.getElementById('search-input');
  const typeFilter = document.getElementById('type-filter').value;

  loadingState.style.display = 'none';

  if (allWords.length === 0) {
    emptyState.style.display = 'flex';
    noResultsState.style.display = 'none';
    grid.innerHTML = '';
    return;
  }

  if (words.length === 0) {
    noResultsState.style.display = 'flex';
    emptyState.style.display = 'none';
    grid.innerHTML = '';
    return;
  }

  emptyState.style.display = 'none';
  noResultsState.style.display = 'none';

  grid.innerHTML = words.map((word, index) => renderCard(word, index)).join('');

  // Attach card event listeners
  grid.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      pendingDeleteId = btn.dataset.id;
      document.getElementById('delete-modal').style.display = 'flex';
    });
  });

  grid.querySelectorAll('.expand-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const meaningEl = document.getElementById(`meaning-${id}`);
      const isExpanded = meaningEl.classList.toggle('expanded');
      btn.textContent = isExpanded ? '▲ Show less' : '▼ Show more';
    });
  });
}

function renderCard(word, index) {
  const now = Date.now();
  const savedDate = new Date(word.savedAt).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric'
  });

  let expiryHtml = '';
  if (word.isExpired) {
    expiryHtml = '<span class="card-expiry expired-label">✕ Expired</span>';
  } else if (!word.expiresAt) {
    expiryHtml = '<span class="card-expiry forever">∞ Forever</span>';
  } else {
    const diff = word.expiresAt - now;
    const days = Math.ceil(diff / (24 * 60 * 60 * 1000));
    if (days <= 1) {
      expiryHtml = `<span class="card-expiry expiring-today">⚠ Expires today</span>`;
    } else if (days <= 7) {
      expiryHtml = `<span class="card-expiry expiring-soon">⏱ ${days}d left</span>`;
    } else {
      const expDate = new Date(word.expiresAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      expiryHtml = `<span class="card-expiry far">Until ${expDate}</span>`;
    }
  }

  const typeBadge = {
    word: '<span class="badge badge-word">Word</span>',
    contextual: '<span class="badge badge-contextual">Context</span>',
    sentence: '<span class="badge badge-sentence">Sentence</span>'
  }[word.type] || '';

  const contextHtml = word.context
    ? `<div class="card-context">${escapeHtml(word.context)}</div>`
    : '';

  const sourceHtml = word.url
    ? `<div class="card-source">
        <span>↗</span>
        <a href="${escapeHtml(word.url)}" target="_blank" title="${escapeHtml(word.pageTitle || word.url)}">
          ${escapeHtml(word.pageTitle || word.url)}
        </a>
      </div>`
    : '';

  const meaningText = escapeHtml(word.meaning || '');
  const isLong = word.meaning && word.meaning.length > 200;

  return `
    <div class="word-card${word.isExpired ? ' expired' : ''}" style="animation-delay: ${index * 40}ms">
      <div class="card-top">
        <div class="card-word">${escapeHtml(word.word)}</div>
        <div class="card-actions">
          <button class="card-btn delete-btn" data-id="${word.id}" title="Delete">✕</button>
        </div>
      </div>

      <div class="card-badges">
        ${typeBadge}
        <span class="badge badge-lang">${escapeHtml(word.language || '')}</span>
      </div>

      ${contextHtml}

      <div class="card-meaning" id="meaning-${word.id}">${meaningText}</div>
      ${isLong ? `<button class="card-expand-btn expand-btn" data-id="${word.id}">▼ Show more</button>` : ''}

      ${sourceHtml}

      <div class="card-footer">
        <span class="card-date">Saved ${savedDate}</span>
        ${expiryHtml}
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function deleteWord(id) {
  allWords = allWords.filter(w => w.id !== id);
  const result = await chrome.storage.local.get('lexai_saved');
  const saved = (result.lexai_saved || []).filter(w => w.id !== id);
  await chrome.storage.local.set({ lexai_saved: saved });
  updateStats();
  renderWords(getFilteredWords());
}

async function clearExpired() {
  const now = Date.now();
  allWords = allWords.filter(w => !w.isExpired);
  const result = await chrome.storage.local.get('lexai_saved');
  const saved = (result.lexai_saved || []).filter(w => !w.expiresAt || w.expiresAt > now);
  await chrome.storage.local.set({ lexai_saved: saved });
  updateStats();
  renderWords(getFilteredWords());
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
  loadWords();

  ['search-input', 'type-filter', 'sort-select'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
      renderWords(getFilteredWords());
    });
    document.getElementById(id).addEventListener('change', () => {
      renderWords(getFilteredWords());
    });
  });

  document.getElementById('clear-expired-btn').addEventListener('click', clearExpired);

  document.getElementById('modal-cancel').addEventListener('click', () => {
    document.getElementById('delete-modal').style.display = 'none';
    pendingDeleteId = null;
  });

  document.getElementById('modal-confirm').addEventListener('click', async () => {
    if (pendingDeleteId) {
      await deleteWord(pendingDeleteId);
      pendingDeleteId = null;
    }
    document.getElementById('delete-modal').style.display = 'none';
  });

  document.getElementById('delete-modal').addEventListener('click', (e) => {
    if (e.target === document.getElementById('delete-modal')) {
      document.getElementById('delete-modal').style.display = 'none';
      pendingDeleteId = null;
    }
  });
});
