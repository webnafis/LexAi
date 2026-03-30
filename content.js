// LexAI Content Script

let selectionBubble = null;
let mainPanel = null;
let currentSelection = null;
let currentRange = null;
let panelVisible = false;
let cachedSettings = null;

// ─── Init ──────────────────────────────────────────────────────────────────

async function init() {
  const existing = document.getElementById('lexai-root');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'lexai-root';
  root.innerHTML = getPanelHTML();
  document.body.appendChild(root);

  selectionBubble = document.getElementById('lexai-bubble');
  mainPanel = document.getElementById('lexai-panel');

  attachEventListeners();
  attachDragBehavior();
  await restoreInsertions();
}

// ─── Panel HTML ────────────────────────────────────────────────────────────

function getPanelHTML() {
  return `
    <div id="lexai-bubble" class="lexai-bubble" style="display:none;">
      <span class="lexai-bubble-icon">✦</span>
      <span class="lexai-bubble-text">LexAI</span>
    </div>

    <div id="lexai-panel" class="lexai-panel" style="display:none;">
      <div class="lp-header" id="lexai-drag-handle">
        <div class="lp-logo">
          <span class="lp-logo-icon">✦</span>
          <span class="lp-logo-text">LexAI</span>
          <span class="lp-drag-hint">⠿</span>
        </div>
        <div class="lp-header-actions">
          <button class="lp-icon-btn" id="lexai-settings-btn" title="Settings">⚙</button>
          <button class="lp-icon-btn" id="lexai-saved-btn" title="Saved Words">☰</button>
          <button class="lp-icon-btn lp-close-btn" id="lexai-close-btn" title="Close">✕</button>
        </div>
      </div>

      <div class="lp-selection-preview">
        <div class="lp-preview-label">SELECTED</div>
        <div class="lp-preview-text" id="lexai-preview-text"></div>
      </div>

      <div class="lp-tabs">
        <button class="lp-tab active" data-tab="word">Word / Phrase</button>
        <button class="lp-tab" data-tab="contextual">In Context</button>
        <button class="lp-tab" data-tab="sentence">Full Sentence</button>
      </div>

      <div class="lp-content">
        <div class="lp-tab-pane active" id="tab-word">
          <button class="lp-analyze-btn" id="btn-analyze-word">
            <span class="lp-btn-icon">⚡</span> Get Word / Phrase Meaning
          </button>
          <div class="lp-result" id="result-word" style="display:none;"></div>
        </div>

        <div class="lp-tab-pane" id="tab-contextual" style="display:none;">
          <div class="lp-context-display" id="lexai-context-display" style="display:none;">
            <div class="lp-context-label">CONTEXT SENTENCE</div>
            <div class="lp-context-text" id="lexai-context-text"></div>
          </div>
          <button class="lp-analyze-btn" id="btn-analyze-contextual">
            <span class="lp-btn-icon">⚡</span> Analyze in Context
          </button>
          <div class="lp-result" id="result-contextual" style="display:none;"></div>
        </div>

        <div class="lp-tab-pane" id="tab-sentence" style="display:none;">
          <button class="lp-analyze-btn" id="btn-analyze-sentence">
            <span class="lp-btn-icon">⚡</span> Translate Full Sentence
          </button>
          <div class="lp-result" id="result-sentence" style="display:none;"></div>
        </div>
      </div>

      <div class="lp-action-bar" id="lexai-action-bar" style="display:none;">
        <button class="lp-action-btn lp-insert-btn" id="lexai-insert-btn">
          <span>↩</span> Insert After Selection
        </button>
        <button class="lp-action-btn lp-save-btn" id="lexai-save-btn">
          <span>⬡</span> Save
        </button>
      </div>

      <div class="lp-save-dialog" id="lexai-save-dialog" style="display:none;">
        <div class="lp-save-title">Save to Library</div>
        <div class="lp-save-row">
          <label class="lp-save-label">Keep for</label>
          <select class="lp-save-select" id="lexai-expiry-select">
            <option value="0">Forever</option>
            <option value="1">1 Day</option>
            <option value="3">3 Days</option>
            <option value="7">1 Week</option>
            <option value="14">2 Weeks</option>
            <option value="30">1 Month</option>
            <option value="90">3 Months</option>
            <option value="custom">Custom date...</option>
          </select>
        </div>
        <div class="lp-save-row" id="lexai-custom-date-row" style="display:none;">
          <label class="lp-save-label">Until</label>
          <input type="date" class="lp-save-input" id="lexai-custom-date" />
        </div>
        <div class="lp-save-actions">
          <button class="lp-save-cancel" id="lexai-save-cancel-btn">Cancel</button>
          <button class="lp-save-confirm" id="lexai-save-confirm-btn">
            <span>⬡</span> Save
          </button>
        </div>
      </div>

      <div class="lp-toast" id="lexai-toast" style="display:none;"></div>
    </div>
  `;
}

// ─── Event Listeners ───────────────────────────────────────────────────────

function attachEventListeners() {
  document.addEventListener('mouseup', onMouseUp);
  document.addEventListener('keyup', onKeyUp);

  document.getElementById('lexai-bubble').addEventListener('click', (e) => {
    e.stopPropagation();
    openPanel();
  });

  document.getElementById('lexai-close-btn').addEventListener('click', closePanel);

  document.getElementById('lexai-settings-btn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'openOptions' });
  });

  document.getElementById('lexai-saved-btn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'openSaved' });
  });

  document.querySelectorAll('.lp-tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  document.getElementById('btn-analyze-word').addEventListener('click', analyzeWord);
  document.getElementById('btn-analyze-contextual').addEventListener('click', analyzeContextual);
  document.getElementById('btn-analyze-sentence').addEventListener('click', analyzeSentence);

  document.getElementById('lexai-insert-btn').addEventListener('click', insertAfterSelection);

  document.getElementById('lexai-save-btn').addEventListener('click', async () => {
    const settings = await getSettings();
    const select = document.getElementById('lexai-expiry-select');
    select.value = settings.defaultExpiry || '0';
    document.getElementById('lexai-custom-date-row').style.display = 'none';
    document.getElementById('lexai-save-dialog').style.display = 'block';
    document.getElementById('lexai-action-bar').style.display = 'none';
  });

  document.getElementById('lexai-expiry-select').addEventListener('change', (e) => {
    document.getElementById('lexai-custom-date-row').style.display =
      e.target.value === 'custom' ? 'flex' : 'none';
  });

  document.getElementById('lexai-save-cancel-btn').addEventListener('click', () => {
    document.getElementById('lexai-save-dialog').style.display = 'none';
    document.getElementById('lexai-action-bar').style.display = 'flex';
  });

  document.getElementById('lexai-save-confirm-btn').addEventListener('click', confirmSave);

  let isSelecting = false;

  document.addEventListener('mousedown', (e) => {
    const panel = document.getElementById('lexai-panel');
    const bubble = document.getElementById('lexai-bubble');
    if (panel && panel.contains(e.target)) return;
    if (bubble && bubble.contains(e.target)) return;
    // User may be starting a selection drag — don't hide bubble yet
    isSelecting = true;
    if (panelVisible) closePanel();
  });

  document.addEventListener('mouseup', () => {
    isSelecting = false;
  });

  // Only hide bubble on a plain click with no resulting selection
  document.addEventListener('click', (e) => {
    if (isSelecting) return;
    const panel = document.getElementById('lexai-panel');
    const bubble = document.getElementById('lexai-bubble');
    if (panel && panel.contains(e.target)) return;
    if (bubble && bubble.contains(e.target)) return;
    const sel = window.getSelection()?.toString()?.trim();
    if (!sel) hideBubble();
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message.action === 'openPanel') {
      currentSelection = message.text;
      openPanel();
    }
  });
}

// ─── Drag Behavior ─────────────────────────────────────────────────────────

function attachDragBehavior() {
  const handle = document.getElementById('lexai-drag-handle');
  const panel = document.getElementById('lexai-panel');
  let isDragging = false;
  let startMouseX, startMouseY, startPanelLeft, startPanelTop;

  handle.addEventListener('mousedown', (e) => {
    // Don't drag when clicking header buttons
    if (e.target.closest('.lp-icon-btn')) return;
    isDragging = true;

    const rect = panel.getBoundingClientRect();
    startMouseX = e.clientX;
    startMouseY = e.clientY;
    startPanelLeft = rect.left + window.scrollX;
    startPanelTop = rect.top + window.scrollY;

    panel.style.transition = 'none';
    handle.classList.add('dragging');
    e.preventDefault();
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - startMouseX;
    const dy = e.clientY - startMouseY;

    let newLeft = startPanelLeft + dx;
    let newTop = startPanelTop + dy;

    // Keep within page bounds
    const panelW = panel.offsetWidth;
    const panelH = panel.offsetHeight;
    const maxLeft = document.documentElement.scrollWidth - panelW - 8;
    const maxTop = document.documentElement.scrollHeight - panelH - 8;
    newLeft = Math.max(8, Math.min(newLeft, maxLeft));
    newTop = Math.max(8, Math.min(newTop, maxTop));

    panel.style.left = `${newLeft}px`;
    panel.style.top = `${newTop}px`;
  });

  document.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    handle.classList.remove('dragging');
    panel.style.transition = '';
  });
}

// ─── Selection Detection ───────────────────────────────────────────────────

function onMouseUp(e) {
  setTimeout(() => handleSelectionChange(e), 10);
}

function onKeyUp(e) {
  if (e.shiftKey || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    setTimeout(() => handleSelectionChange(e), 10);
  }
}

function handleSelectionChange(e) {
  const panel = document.getElementById('lexai-panel');
  if (panel && panel.contains(e.target)) return;

  // Don't trigger on inserted meaning marks
  if (e.target.closest && e.target.closest('.lexai-inserted-meaning')) return;

  const selection = window.getSelection();
  const text = selection?.toString()?.trim();

  if (text && text.length > 0) {
    currentSelection = text;
    currentRange = selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
    showBubble(e.clientX, e.clientY);
  } else {
    if (!panelVisible) hideBubble();
  }
}

function showBubble(x, y) {
  const bubble = document.getElementById('lexai-bubble');
  if (!bubble) return;
  bubble.style.left = `${x + window.scrollX - 30}px`;
  bubble.style.top = `${y + window.scrollY - 50}px`;
  bubble.style.display = 'flex';
  requestAnimationFrame(() => {
    bubble.style.opacity = '1';
    bubble.style.transform = 'scale(1) translateY(0)';
  });
}

function hideBubble() {
  const bubble = document.getElementById('lexai-bubble');
  if (!bubble) return;
  bubble.style.opacity = '0';
  bubble.style.transform = 'scale(0.8) translateY(4px)';
  setTimeout(() => { bubble.style.display = 'none'; }, 200);
}

// ─── Panel Open / Close ────────────────────────────────────────────────────

async function openPanel() {
  hideBubble();
  const panel = document.getElementById('lexai-panel');
  if (!panel) return;

  resetResults();

  const preview = document.getElementById('lexai-preview-text');
  if (preview) preview.textContent = currentSelection || '';

  const context = getContextSentence(currentSelection);
  const ctxDisplay = document.getElementById('lexai-context-display');
  const ctxText = document.getElementById('lexai-context-text');
  if (context && ctxText) {
    ctxText.textContent = context;
    ctxDisplay.style.display = 'block';
  } else {
    ctxDisplay.style.display = 'none';
  }

  panel.style.display = 'flex';
  panelVisible = true;
  requestAnimationFrame(() => {
    panel.style.opacity = '1';
    panel.style.transform = 'translateY(0) scale(1)';
  });

  positionPanel();

  // Apply behavior settings
  const settings = await getSettings();
  switchTab(settings.defaultTab);

  if (settings.autoAnalyze) {
    if (settings.defaultTab === 'word') analyzeWord();
    else if (settings.defaultTab === 'contextual') analyzeContextual();
    else if (settings.defaultTab === 'sentence') analyzeSentence();
  }
}

function closePanel() {
  const panel = document.getElementById('lexai-panel');
  if (!panel) return;
  panel.style.opacity = '0';
  panel.style.transform = 'translateY(12px) scale(0.97)';
  setTimeout(() => {
    panel.style.display = 'none';
    panelVisible = false;
  }, 250);
}

function positionPanel() {
  const panel = document.getElementById('lexai-panel');
  if (!panel || !currentRange) return;

  const rect = currentRange.getBoundingClientRect();
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const viewW = window.innerWidth;
  const viewH = window.innerHeight;
  const panelW = 380;
  const panelH = 500;

  let left = rect.left + scrollX;
  let top = rect.bottom + scrollY + 12;

  if (left + panelW > viewW + scrollX) left = viewW + scrollX - panelW - 16;
  if (left < scrollX + 8) left = scrollX + 8;
  if (top + panelH > viewH + scrollY) top = rect.top + scrollY - panelH - 12;
  if (top < scrollY + 8) top = scrollY + 8;

  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

function resetResults() {
  ['word', 'contextual', 'sentence'].forEach(type => {
    const el = document.getElementById(`result-${type}`);
    if (el) { el.style.display = 'none'; el.innerHTML = ''; }
  });
  document.getElementById('lexai-action-bar').style.display = 'none';
  document.getElementById('lexai-save-dialog').style.display = 'none';
}

function switchTab(tabName) {
  document.querySelectorAll('.lp-tab').forEach(t =>
    t.classList.toggle('active', t.dataset.tab === tabName)
  );
  document.querySelectorAll('.lp-tab-pane').forEach(p => {
    const isActive = p.id === `tab-${tabName}`;
    p.style.display = isActive ? 'flex' : 'none';
    p.classList.toggle('active', isActive);
  });
}

// ─── Context Extraction ────────────────────────────────────────────────────

function getContextSentence(selectedText) {
  if (!currentRange || !selectedText) return '';
  try {
    const container = currentRange.startContainer;
    const fullText = container.textContent || '';
    const sentences = fullText.match(/[^.!?]*[.!?]*/g) || [];
    for (const sentence of sentences) {
      if (sentence.includes(selectedText) && sentence.trim().length > selectedText.length) {
        return sentence.trim();
      }
    }
    const idx = fullText.indexOf(selectedText);
    if (idx === -1) return '';
    const start = Math.max(0, idx - 100);
    const end = Math.min(fullText.length, idx + selectedText.length + 100);
    return fullText.slice(start, end).trim();
  } catch (e) {
    return '';
  }
}

// ─── Settings ──────────────────────────────────────────────────────────────

async function getSettings() {
  const result = await chrome.storage.local.get([
    'lexai_api_key', 'lexai_language', 'lexai_model',
    'lexai_auto_analyze', 'lexai_default_tab', 'lexai_default_expiry'
  ]);
  return {
    apiKey: result.lexai_api_key || '',
    language: result.lexai_language || 'Bengali',
    model: result.lexai_model || 'gemini-2.5-flash',
    autoAnalyze: result.lexai_auto_analyze ?? false,
    defaultTab: result.lexai_default_tab || 'word',
    defaultExpiry: result.lexai_default_expiry || '0'
  };
}

// ─── Analysis ──────────────────────────────────────────────────────────────

function cleanText(text) {
  // Normalize whitespace but preserve sentence boundaries
  return text.replace(/\s+/g, ' ').trim();
}

function countSentences(text) {
  const matches = text.match(/[^.!?]+[.!?]+/g);
  return matches ? matches.length : 1;
}

async function analyzeWord() {
  const settings = await getSettings();
  if (!settings.apiKey) { showToast('⚠ Please set your Gemini API key in Settings', 'warn'); return; }
  const text = cleanText(currentSelection);
  if (!text) return;

  const sentenceCount = countSentences(text);
  let prompt;

  if (sentenceCount > 1) {
    // Multiple sentences selected — explain each
    prompt = `You are a helpful language assistant. The user selected multiple sentences:

${text}

For each sentence, provide a brief meaning/explanation in ${settings.language}.

Format your response as:
**Sentence 1:** [original]
[Meaning in ${settings.language}]

**Sentence 2:** [original]
[Meaning in ${settings.language}]

...and so on for every sentence. Cover ALL sentences — do not skip any.`;
  } else {
    prompt = `You are a helpful language assistant. The user selected the text: "${text}"

Please provide a clear and concise meaning/definition of this word or phrase in ${settings.language}.

Format your response as:
**[Word/Phrase]**
[Definition in ${settings.language}]

Part of Speech: [noun/verb/adjective/etc if applicable]
Example: [One example sentence, then its meaning in ${settings.language}]

Keep it clear and educational. Respond primarily in ${settings.language} for the definition parts.`;
  }

  await runAnalysis('word', settings, prompt);
}

async function analyzeContextual() {
  const settings = await getSettings();
  if (!settings.apiKey) { showToast('⚠ Please set your Gemini API key in Settings', 'warn'); return; }
  const text = cleanText(currentSelection);
  const context = document.getElementById('lexai-context-text')?.textContent || '';
  if (!text) return;

  const sentenceCount = countSentences(text);
  let prompt;

  if (sentenceCount > 1) {
    prompt = `You are a helpful language assistant. The user selected these sentences:

${text}

Surrounding context: "${context || 'none'}"

Explain the meaning of each sentence in context, in ${settings.language}. Cover ALL sentences.

Format as:
**Sentence 1:** [original]
[Contextual meaning in ${settings.language}]

**Sentence 2:** [original]
[Contextual meaning in ${settings.language}]

...and so on for every sentence.`;
  } else {
    prompt = `You are a helpful language assistant. The user selected "${text}" from the following context:
"${context || 'No additional context available'}"

Explain the meaning of "${text}" specifically as it is used in this context, in ${settings.language}.

Format your response as:
**Contextual Meaning**
[Explain the meaning in ${settings.language} based on the context]

**Why this meaning?**
[Brief explanation of how the context determines this meaning, in ${settings.language}]

Keep it clear and focused on the contextual usage.`;
  }

  await runAnalysis('contextual', settings, prompt);
}

async function analyzeSentence() {
  const settings = await getSettings();
  if (!settings.apiKey) { showToast('⚠ Please set your Gemini API key in Settings', 'warn'); return; }
  const text = cleanText(currentSelection);
  if (!text) return;

  const sentenceCount = countSentences(text);
  let prompt;

  if (sentenceCount > 1) {
    prompt = `You are a helpful language assistant. Translate ALL of the following sentences into ${settings.language}. Do not skip any sentence.

Text to translate:
${text}

Format your response as:
**Full Translation:**
[Complete translation of all sentences in ${settings.language}]

**Sentence by Sentence:**
1. [original sentence 1] → [translation in ${settings.language}]
2. [original sentence 2] → [translation in ${settings.language}]
...continue for every sentence.

Translate everything accurately and completely.`;
  } else {
    prompt = `You are a helpful language assistant. Please translate and explain the following text into ${settings.language}:

"${text}"

Format your response as:
**Translation to ${settings.language}:**
[Complete translation]

**Explanation:**
[Brief explanation of the meaning and any important nuances, in ${settings.language}]

Provide an accurate, natural translation.`;
  }

  await runAnalysis('sentence', settings, prompt);
}

async function runAnalysis(type, settings, prompt) {
  const resultEl = document.getElementById(`result-${type}`);
  const btnEl = document.getElementById(`btn-analyze-${type}`);
  if (!resultEl || !btnEl) return;

  const btnLabels = {
    word: 'Get Word / Phrase Meaning',
    contextual: 'Analyze in Context',
    sentence: 'Translate Full Sentence'
  };

  btnEl.disabled = true;
  btnEl.innerHTML = '<span class="lp-spinner"></span> Analyzing...';
  resultEl.style.display = 'block';
  resultEl.innerHTML = '<div class="lp-loading"><div class="lp-dots"><span></span><span></span><span></span></div><div class="lp-loading-text">Asking Gemini AI...</div></div>';
  document.getElementById('lexai-action-bar').style.display = 'none';

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'callGemini',
      payload: { apiKey: settings.apiKey, model: settings.model, prompt }
    });
    if (!response.success) throw new Error(response.error);

    resultEl.innerHTML = `<div class="lp-result-content">${formatMarkdown(response.data)}</div>`;
    document.getElementById('lexai-action-bar').style.display = 'flex';
  } catch (err) {
    resultEl.innerHTML = `<div class="lp-error"><span class="lp-error-icon">⚠</span><span>${err.message}</span></div>`;
  } finally {
    btnEl.disabled = false;
    btnEl.innerHTML = `<span class="lp-btn-icon">⚡</span> ${btnLabels[type]}`;
  }
}

function formatMarkdown(text) {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^/, '<p>')
    .replace(/$/, '</p>');
}

// ─── Persistent Insertions ─────────────────────────────────────────────────

async function insertAfterSelection() {
  if (!currentRange) { showToast('Selection lost — please re-select text', 'warn'); return; }

  const activeTab = document.querySelector('.lp-tab.active')?.dataset.tab;
  const resultEl = document.getElementById(`result-${activeTab}`);
  if (!resultEl) return;

  const meaningText = (resultEl.innerText || resultEl.textContent || '').trim();
  if (!meaningText) return;

  try {
    const id = Date.now().toString();
    const selectedText = currentSelection;

    // Capture surrounding context from the end container for disambiguation
    const endContainer = currentRange.endContainer;
    const endOffset    = currentRange.endOffset;
    const nodeText     = endContainer.textContent || '';
    // 120 chars ending at the selection end — used to find the right match on restore
    const contextSnippet = nodeText.substring(Math.max(0, endOffset - 120), endOffset);

    // Insert the span at end of selection right now
    const insertionRange = currentRange.cloneRange();
    insertionRange.collapse(false);
    const span = createInsertionSpan(id, meaningText);
    insertionRange.insertNode(span);

    await saveInsertion({
      id,
      url: window.location.href,
      selectedText,       // exact selected text — primary anchor
      contextSnippet,     // up-to-120 chars ending at insertion point — for disambiguation
      meaning: meaningText,
      insertedAt: Date.now()
    });

    showToast('✓ Meaning inserted — will stay after reload');
  } catch (e) {
    showToast('Could not insert here', 'warn');
  }
}

function createInsertionSpan(id, meaningText) {
  const span = document.createElement('span');
  span.className = 'lexai-inserted-meaning';
  span.dataset.insertionId = id;

  const mark = document.createElement('mark');
  mark.className = 'lexai-meaning-mark';
  mark.textContent = `[${meaningText}]`;

  const del = document.createElement('button');
  del.className = 'lexai-del-btn';
  del.title = 'Remove this meaning';
  del.textContent = '×';
  del.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    removeInsertion(id, span);
  });

  span.appendChild(document.createTextNode(' '));
  span.appendChild(mark);
  mark.appendChild(del);
  return span;
}

async function removeInsertion(id, spanEl) {
  spanEl.remove();
  const result = await chrome.storage.local.get('lexai_insertions');
  const insertions = (result.lexai_insertions || []).filter(i => i.id !== id);
  await chrome.storage.local.set({ lexai_insertions: insertions });
}

async function saveInsertion(entry) {
  const result = await chrome.storage.local.get('lexai_insertions');
  const insertions = result.lexai_insertions || [];
  // Avoid duplicates (re-insert after extension reload in same session)
  const deduped = insertions.filter(i => i.id !== entry.id);
  deduped.push(entry);
  await chrome.storage.local.set({ lexai_insertions: deduped });
}

async function restoreInsertions() {
  const result = await chrome.storage.local.get('lexai_insertions');
  const insertions = (result.lexai_insertions || []).filter(
    i => i.url === window.location.href
  );
  if (!insertions.length) return;

  // Sort oldest first so insertions appear in original order
  insertions.sort((a, b) => a.insertedAt - b.insertedAt);

  const pending = new Set(insertions.map(i => i.id));

  function attemptAll() {
    for (const ins of insertions) {
      if (!pending.has(ins.id)) continue;
      if (tryRestoreInsertion(ins)) pending.delete(ins.id);
    }
  }

  // Attempt 1: after a short wait for DOM to be ready
  await new Promise(r => setTimeout(r, 300));
  attemptAll();
  if (pending.size === 0) return;

  // Attempt 2: after page fully loaded
  await new Promise(r => setTimeout(r, 1200));
  attemptAll();
  if (pending.size === 0) return;

  // Attempt 3: watch DOM mutations for dynamic/SPA pages
  let timer;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      attemptAll();
      if (pending.size === 0) observer.disconnect();
    }, 400);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 12000);
}

function tryRestoreInsertion(insertion) {
  try {
    const selectedText   = insertion.selectedText || insertion.tailAnchor || '';
    const contextSnippet = insertion.contextSnippet || insertion.afterAnchor || '';
    if (!selectedText) return false;

    // Collect all visible text nodes, skipping our own inserted marks
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (node.parentElement && node.parentElement.closest('.lexai-inserted-meaning')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    // Gather candidate nodes that contain selectedText
    const candidates = [];
    let node;
    while ((node = walker.nextNode())) {
      const t = node.textContent;
      if (t.includes(selectedText)) {
        candidates.push(node);
      }
    }

    if (candidates.length === 0) return false;

    // Pick the best candidate using contextSnippet
    let bestNode = candidates[0];
    let bestOffset = candidates[0].textContent.indexOf(selectedText) + selectedText.length;

    if (candidates.length > 1 && contextSnippet) {
      for (const cand of candidates) {
        const t    = cand.textContent;
        const idx  = t.indexOf(selectedText);
        if (idx === -1) continue;
        const endIdx     = idx + selectedText.length;
        // Build a snippet of up to 120 chars ending at this position
        const candSnippet = t.substring(Math.max(0, endIdx - 120), endIdx);
        // Score by how much of contextSnippet overlaps (suffix match)
        const overlapLen = longestSuffixMatch(contextSnippet, candSnippet);
        if (overlapLen > longestSuffixMatch(contextSnippet,
              bestNode.textContent.substring(
                Math.max(0, bestOffset - 120), bestOffset))) {
          bestNode   = cand;
          bestOffset = endIdx;
        }
      }
    }

    // Insert span right after selectedText in bestNode
    const range = document.createRange();
    range.setStart(bestNode, bestOffset);
    range.collapse(true);
    const span = createInsertionSpan(insertion.id, insertion.meaning);
    range.insertNode(span);
    return true;

  } catch (e) {
    return false;
  }
}

// Returns length of longest suffix of `a` that is a prefix of `b`
function longestSuffixMatch(a, b) {
  let best = 0;
  const maxCheck = Math.min(a.length, b.length, 40);
  for (let len = 1; len <= maxCheck; len++) {
    if (a.slice(-len) === b.slice(0, len)) best = len;
  }
  return best;
}

// ─── Save to Library ───────────────────────────────────────────────────────

async function confirmSave() {
  const select = document.getElementById('lexai-expiry-select');
  const customDate = document.getElementById('lexai-custom-date');
  let expiresAt = null;

  if (select.value === 'custom') {
    const dateVal = customDate.value;
    if (!dateVal) { showToast('Please select a date', 'warn'); return; }
    expiresAt = new Date(dateVal).getTime();
  } else if (select.value !== '0') {
    expiresAt = Date.now() + parseInt(select.value) * 24 * 60 * 60 * 1000;
  }

  const activeTab = document.querySelector('.lp-tab.active')?.dataset.tab;
  const resultEl = document.getElementById(`result-${activeTab}`);
  const meaning = resultEl?.innerText?.trim() || '';
  const context = document.getElementById('lexai-context-text')?.textContent || '';
  const settings = await getSettings();

  const response = await chrome.runtime.sendMessage({
    action: 'saveWord',
    payload: {
      word: currentSelection,
      context,
      meaning,
      type: activeTab,
      language: settings.language,
      expiresAt,
      url: window.location.href,
      pageTitle: document.title
    }
  });

  if (response.success) {
    document.getElementById('lexai-save-dialog').style.display = 'none';
    const expText = expiresAt ? `until ${new Date(expiresAt).toLocaleDateString()}` : 'forever';
    showToast(`⬡ Saved ${expText}`);
  } else {
    showToast('Save failed: ' + response.error, 'error');
  }
}

// ─── Toast ─────────────────────────────────────────────────────────────────

function showToast(message, type = 'success') {
  const toast = document.getElementById('lexai-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.className = `lp-toast lp-toast-${type}`;
  toast.style.display = 'block';
  toast.style.opacity = '1';
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => { toast.style.display = 'none'; }, 300);
  }, 2800);
}

// ─── Bootstrap ─────────────────────────────────────────────────────────────

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
