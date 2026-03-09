/* ── State ───────────────────────────────────────────────────── */
let nextId = 1;
let decision = '';
let options   = []; // [{id, name}]
let coreValues = []; // [{id, name, impactScore}]
let ratings   = {}; // { `opt${oId}_val${vId}`: 1-10 }
let suggestions      = [];
let addedSuggestions = new Set();
let isLoadingSuggestions = false;

function genId() { return nextId++; }

/* ── DOM refs ────────────────────────────────────────────────── */
const decisionInput    = document.getElementById('decision-input');
const suggestBtn       = document.getElementById('suggest-btn');
const suggestIcon      = document.getElementById('suggest-icon');
const suggestText      = document.getElementById('suggest-text');
const suggestionsArea  = document.getElementById('suggestions-area');
const suggestionsChips = document.getElementById('suggestions-chips');

const optionsList   = document.getElementById('options-list');
const optionInput   = document.getElementById('option-input');
const addOptionBtn  = document.getElementById('add-option-btn');

const valuesList       = document.getElementById('values-list');
const valueNameInput   = document.getElementById('value-name-input');
const valueImpactInput = document.getElementById('value-impact-input');
const addValueBtn      = document.getElementById('add-value-btn');

const step4        = document.getElementById('step-4');
const tableWrapper = document.getElementById('table-wrapper');

const step5            = document.getElementById('step-5');
const resultsContainer = document.getElementById('results-container');

/* ── Score calculation ───────────────────────────────────────── */
function calculateScores() {
  return options
    .map(opt => {
      const score = coreValues.reduce((sum, val) => {
        const r = Number(ratings[`opt${opt.id}_val${val.id}`] || 0);
        return sum + val.impactScore * r;
      }, 0);
      return { id: opt.id, name: opt.name, score };
    })
    .sort((a, b) => b.score - a.score);
}

/* ── Render: Options tags ────────────────────────────────────── */
function renderOptions() {
  optionsList.innerHTML = '';
  options.forEach(opt => {
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.innerHTML = `
      <span>${escHtml(opt.name)}</span>
      <button class="tag-remove" title="Remove option" data-id="${opt.id}">×</button>
    `;
    tag.querySelector('.tag-remove').addEventListener('click', () => removeOption(opt.id));
    optionsList.appendChild(tag);
  });
}

/* ── Render: Core values list ────────────────────────────────── */
function renderValues() {
  valuesList.innerHTML = '';
  coreValues.forEach(val => {
    const row = document.createElement('div');
    row.className = 'value-row';
    row.innerHTML = `
      <input
        type="text"
        class="value-name-edit"
        data-id="${val.id}"
        value="${escHtml(val.name)}"
        placeholder="Value name"
        title="Edit value name"
      />
      <div class="impact-badge-wrap">
        <label class="impact-label" for="impact-${val.id}">Impact</label>
        <input
          type="number"
          class="value-impact-edit"
          id="impact-${val.id}"
          data-id="${val.id}"
          value="${val.impactScore}"
          min="1"
          max="100"
          title="Impact score (1–100)"
        />
      </div>
      <button class="btn btn-ghost" title="Remove value" data-id="${val.id}">✕</button>
    `;

    row.querySelector('.value-name-edit').addEventListener('input', e => {
      const v = coreValues.find(x => x.id === val.id);
      if (v) v.name = e.target.value;
      renderScoringTable();
      renderResults();
    });

    row.querySelector('.value-impact-edit').addEventListener('input', e => {
      const v = coreValues.find(x => x.id === val.id);
      if (v) v.impactScore = clampImpact(Number(e.target.value));
      renderScoringTable();
      renderResults();
    });

    row.querySelector('.btn-ghost').addEventListener('click', () => removeValue(val.id));
    valuesList.appendChild(row);
  });
}

/* ── Render: Suggestion chips ────────────────────────────────── */
function renderSuggestions() {
  if (isLoadingSuggestions) {
    suggestionsArea.style.display = 'block';
    suggestionsChips.innerHTML = `
      <div class="chip-loading">
        <div class="spinner"></div>
        <span>Claude is thinking…</span>
      </div>
    `;
    return;
  }

  if (!suggestions.length) {
    suggestionsArea.style.display = 'none';
    return;
  }

  suggestionsArea.style.display = 'block';
  suggestionsChips.innerHTML = '';

  suggestions.forEach(s => {
    const chip = document.createElement('button');
    chip.className = 'chip' + (addedSuggestions.has(s) ? ' added' : '');
    chip.textContent = s;
    chip.title = addedSuggestions.has(s) ? 'Already added' : `Add "${s}" as a core value`;

    if (!addedSuggestions.has(s)) {
      chip.addEventListener('click', () => addValueFromSuggestion(s));
    }
    suggestionsChips.appendChild(chip);
  });
}

/* ── Render: Scoring Table ───────────────────────────────────── */
function renderScoringTable() {
  const visible = options.length > 0 && coreValues.length > 0;
  step4.style.display = visible ? '' : 'none';
  if (!visible) return;

  const scores = calculateScores();
  const maxScore = scores[0]?.score || 1;

  // Build table
  const table = document.createElement('table');
  table.className = 'scoring-table';

  // Header row
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  headerRow.innerHTML = `
    <th class="col-value-name">Core Value</th>
    <th class="col-impact">Impact</th>
  `;
  options.forEach(opt => {
    const th = document.createElement('th');
    th.className = 'th-option';
    th.textContent = opt.name || '—';
    headerRow.appendChild(th);
  });
  thead.appendChild(headerRow);
  table.appendChild(thead);

  // Body rows
  const tbody = document.createElement('tbody');
  coreValues.forEach(val => {
    const tr = document.createElement('tr');

    const nameTd = document.createElement('td');
    nameTd.className = 'col-value-name';
    nameTd.title = val.name;
    nameTd.textContent = val.name || '—';
    tr.appendChild(nameTd);

    const impactTd = document.createElement('td');
    impactTd.className = 'col-impact';
    impactTd.textContent = val.impactScore;
    tr.appendChild(impactTd);

    options.forEach(opt => {
      const td = document.createElement('td');
      const key = `opt${opt.id}_val${val.id}`;
      const currentVal = ratings[key] || '';

      const input = document.createElement('input');
      input.type = 'number';
      input.className = 'rating-input';
      input.min = 1;
      input.max = 10;
      input.value = currentVal;
      input.placeholder = '—';
      input.title = `Rate how well "${opt.name}" satisfies "${val.name}" (1–10)`;

      input.addEventListener('input', e => {
        const v = e.target.value === '' ? '' : clampRating(Number(e.target.value));
        ratings[key] = v === '' ? 0 : v;
        if (v !== '' && e.target.value !== String(v)) e.target.value = v;
        updateScoreFooter(table, scores);
        renderResults();
      });

      if (currentVal >= 8) input.classList.add('highlight');

      td.appendChild(input);
      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });
  table.appendChild(tbody);

  // Score footer
  const tfoot = document.createElement('tfoot');
  const scoreRow = buildScoreRow(scores);
  tfoot.appendChild(scoreRow);
  table.appendChild(tfoot);

  tableWrapper.innerHTML = '';
  tableWrapper.appendChild(table);
}

function buildScoreRow(scores) {
  const scoreMap = {};
  scores.forEach(s => { scoreMap[s.id] = s.score; });
  const maxScore = scores[0]?.score || 1;

  const tr = document.createElement('tr');
  tr.className = 'score-row';

  const labelTd = document.createElement('td');
  labelTd.className = 'col-value-name';
  labelTd.textContent = 'Final Score';
  tr.appendChild(labelTd);

  const emptyTd = document.createElement('td');
  emptyTd.textContent = '';
  tr.appendChild(emptyTd);

  options.forEach(opt => {
    const td = document.createElement('td');
    td.className = 'score-cell';
    td.dataset.optId = opt.id;
    const s = scoreMap[opt.id] || 0;
    if (s === maxScore && s > 0) td.classList.add('top');
    td.textContent = s.toLocaleString();
    tr.appendChild(td);
  });

  return tr;
}

function updateScoreFooter(table, _oldScores) {
  const scores = calculateScores();
  const maxScore = scores[0]?.score || 1;
  const scoreMap = {};
  scores.forEach(s => { scoreMap[s.id] = s.score; });

  const cells = table.querySelectorAll('tfoot .score-cell');
  cells.forEach(cell => {
    const optId = Number(cell.dataset.optId);
    const s = scoreMap[optId] || 0;
    cell.textContent = s.toLocaleString();
    cell.classList.toggle('top', s === maxScore && s > 0);
  });

  renderResults();
}

/* ── Render: Results ─────────────────────────────────────────── */
function renderResults() {
  const scores = calculateScores();
  const hasScores = scores.some(s => s.score > 0);

  const visible = options.length > 0 && coreValues.length > 0;
  step5.style.display = visible ? '' : 'none';
  if (!visible) return;

  const maxScore = scores[0]?.score || 1;
  const medals = ['🥇', '🥈', '🥉'];

  resultsContainer.innerHTML = '';

  if (!hasScores) {
    resultsContainer.innerHTML = `
      <p class="empty-state">Start rating options in the table above to see results here.</p>
    `;
    return;
  }

  scores.forEach((item, i) => {
    const rank = i + 1;
    const pct = maxScore > 0 ? (item.score / maxScore) * 100 : 0;

    const div = document.createElement('div');
    div.className = `result-item rank-${rank}`;

    div.innerHTML = `
      <div class="rank-medal">${medals[i] || `<div class="rank-number">${rank}</div>`}</div>
      <div class="result-info">
        <div class="result-name">${escHtml(item.name)}</div>
        <div class="result-bar-wrap">
          <div class="result-bar" style="width: ${pct.toFixed(1)}%"></div>
        </div>
      </div>
      <div class="result-score">
        <div class="result-score-value">${item.score.toLocaleString()}</div>
        <div class="result-score-label">points</div>
      </div>
    `;

    resultsContainer.appendChild(div);
  });
}

/* ── Actions ─────────────────────────────────────────────────── */
function addOption(name) {
  const trimmed = name.trim();
  if (!trimmed) return;
  options.push({ id: genId(), name: trimmed });
  renderOptions();
  renderScoringTable();
  renderResults();
}

function removeOption(id) {
  options = options.filter(o => o.id !== id);
  // Clean up ratings for removed option
  Object.keys(ratings).forEach(k => {
    if (k.startsWith(`opt${id}_`)) delete ratings[k];
  });
  renderOptions();
  renderScoringTable();
  renderResults();
}

function addValue(name, impactScore) {
  const trimmed = name.trim();
  if (!trimmed) return;
  const impact = clampImpact(Number(impactScore) || 50);
  coreValues.push({ id: genId(), name: trimmed, impactScore: impact });
  renderValues();
  renderScoringTable();
  renderResults();
}

function addValueFromSuggestion(s) {
  addedSuggestions.add(s);
  addValue(s, 50);
  renderSuggestions();
}

function removeValue(id) {
  coreValues = coreValues.filter(v => v.id !== id);
  // Clean up ratings for removed value
  Object.keys(ratings).forEach(k => {
    if (k.endsWith(`_val${id}`)) delete ratings[k];
  });
  renderValues();
  renderScoringTable();
  renderResults();
}

/* ── Suggestions API ─────────────────────────────────────────── */
async function fetchSuggestions() {
  if (!decision.trim()) return;

  isLoadingSuggestions = true;
  suggestions = [];
  addedSuggestions.clear();
  renderSuggestions();
  setSuggestBtnState(true);

  try {
    const res = await fetch('/api/suggest-values', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    const data = await res.json();
    suggestions = Array.isArray(data.suggestions) ? data.suggestions : [];
  } catch (err) {
    console.error('Suggestion fetch failed:', err);
    suggestions = [];
    suggestionsChips.innerHTML = `
      <span style="color: var(--danger); font-size:.85rem;">
        ⚠️ ${escHtml(err.message)}
      </span>
    `;
    suggestionsArea.style.display = 'block';
    isLoadingSuggestions = false;
    setSuggestBtnState(false);
    return;
  }

  isLoadingSuggestions = false;
  setSuggestBtnState(false);
  renderSuggestions();
}

function setSuggestBtnState(loading) {
  suggestBtn.disabled = loading || !decision.trim();
  suggestIcon.textContent = loading ? '' : '✨';
  suggestText.textContent = loading ? 'Asking Claude…' : 'Suggest Values';
  if (loading) {
    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    suggestIcon.replaceWith(spinner);
    spinner.id = 'suggest-icon';
  } else {
    const oldSpinner = document.getElementById('suggest-icon');
    if (oldSpinner && oldSpinner.classList.contains('spinner')) {
      const icon = document.createElement('span');
      icon.id = 'suggest-icon';
      icon.className = 'btn-icon';
      icon.textContent = '✨';
      oldSpinner.replaceWith(icon);
    }
  }
}

/* ── Utility ─────────────────────────────────────────────────── */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clampImpact(v) { return Math.min(100, Math.max(1, isNaN(v) ? 50 : v)); }
function clampRating(v) { return Math.min(10, Math.max(1, isNaN(v) ? 1 : v)); }

/* ── Event wiring ────────────────────────────────────────────── */

// Decision input
decisionInput.addEventListener('input', e => {
  decision = e.target.value;
  suggestBtn.disabled = !decision.trim();
});
decisionInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') suggestBtn.click();
});

// Suggest button
suggestBtn.addEventListener('click', fetchSuggestions);

// Add option
addOptionBtn.addEventListener('click', () => {
  addOption(optionInput.value);
  optionInput.value = '';
  optionInput.focus();
});
optionInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    addOption(optionInput.value);
    optionInput.value = '';
  }
});

// Add core value
addValueBtn.addEventListener('click', () => {
  addValue(valueNameInput.value, valueImpactInput.value);
  valueNameInput.value = '';
  valueImpactInput.value = 50;
  valueNameInput.focus();
});
valueNameInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    addValue(valueNameInput.value, valueImpactInput.value);
    valueNameInput.value = '';
    valueImpactInput.value = 50;
  }
});

/* ── What now panel ──────────────────────────────────────────── */
const whatNowBtn   = document.getElementById('what-now-btn');
const whatNowPanel = document.getElementById('what-now-panel');
whatNowBtn.addEventListener('click', () => {
  const open = whatNowPanel.style.display !== 'none';
  whatNowPanel.style.display = open ? 'none' : 'block';
  whatNowBtn.classList.toggle('active', !open);
});

/* ── Init ────────────────────────────────────────────────────── */
suggestBtn.disabled = true;
renderOptions();
renderValues();
renderScoringTable();
renderResults();
