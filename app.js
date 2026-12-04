(function () {
  'use strict';

  const schemes = window.ValidatorSchemes;
  const simulator = window.ValidatorSimulator;

  const state = {
    schemeId: 'luhn',
    mode: 'verify',
    lastValid: null,
    lastSim: null,
    reportView: 'slipped',
    reportFilter: 'all'
  };

  const $ = (id) => document.getElementById(id);
  const schemeTabsEl = $('scheme-tabs');
  const schemeSummaryEl = $('scheme-summary');
  const modeBtns = document.querySelectorAll('.panel-head .seg-btn[data-mode]');
  const inputEl = $('number-input');
  const inputLabelEl = $('input-label');
  const submitBtnEl = $('submit-btn');
  const resultBannerEl = $('result-banner');
  const traceWrapEl = $('trace-wrap');
  const traceFormulaEl = $('trace-formula');
  const traceBodyEl = $('trace-body');
  const labStageEl = $('lab-particle-stage');
  const categoryTogglesEl = $('category-toggles');
  const simNoticeEl = $('sim-notice');
  const simResultsEl = $('sim-results');
  const simKpisEl = $('sim-kpis');
  const simBreakdownBodyEl = $('sim-breakdown-body');
  const viewSlippedBtnEl = $('view-slipped-btn');
  const viewCaughtBtnEl = $('view-caught-btn');
  const reportFilterPillsEl = $('report-filter-pills');
  const reportListEl = $('report-list');

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearEl(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function pct(val) {
    return val === null || val === undefined ? 'n/a' : val.toFixed(1) + '%';
  }

  function renderSchemes() {
    clearEl(schemeTabsEl);
    for (const s of schemes.listSchemes()) {
      const active = s.id === state.schemeId;
      const btn = el('button', 'scheme-tab' + (active ? ' active' : ''));
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.append(el('span', 'scheme-tab-title', s.name), el('span', 'scheme-tab-sub', s.usedFor));
      btn.addEventListener('click', () => {
        state.schemeId = s.id;
        renderSchemes();
        if (inputEl.value.trim()) handleSubmit();
        else resetOutput('Verify or compute a valid number above to run the typing-error simulation.');
      });
      schemeTabsEl.appendChild(btn);
    }

    const active = schemes.getScheme(state.schemeId);
    schemeSummaryEl.textContent = active.summary + ' Accepted characters: ' + active.allowedChars + '.';
    inputEl.placeholder = state.mode === 'verify' ? active.verifyPlaceholder : active.computePlaceholder;
    if (labStageCtrl && typeof labStageCtrl.setMode === 'function') {
      labStageCtrl.setMode(state.schemeId);
    }
  }

  function renderToggles() {
    clearEl(categoryTogglesEl);
    for (const meta of Object.values(simulator.CATEGORY_META)) {
      const label = el('label', 'filter-check');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.value = meta.id;
      cb.title = meta.description;
      cb.addEventListener('change', () => {
        if (state.lastValid) runSimulation(state.lastValid);
      });
      label.append(cb, document.createTextNode(meta.shortLabel));
      categoryTogglesEl.appendChild(label);
    }
  }

  function selectedCategories() {
    const out = [];
    categoryTogglesEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      if (cb.checked) out.push(cb.value);
    });
    return out;
  }

  function setMode(mode) {
    state.mode = mode;
    modeBtns.forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    inputLabelEl.textContent = mode === 'verify'
      ? 'Full number (including final check digit)'
      : 'Payload (without check digit)';
    submitBtnEl.textContent = mode === 'verify' ? 'Verify' : 'Compute Check Digit';

    const active = schemes.getScheme(state.schemeId);
    inputEl.placeholder = mode === 'verify' ? active.verifyPlaceholder : active.computePlaceholder;

    if (inputEl.value.trim()) handleSubmit();
    else {
      resultBannerEl.classList.add('hidden');
      traceWrapEl.classList.add('hidden');
    }
  }

  function showBanner(kind, title, detail, actionBtn) {
    clearEl(resultBannerEl);
    resultBannerEl.className = 'banner ' + (kind === 'valid' ? 'banner-valid' : 'banner-alert');
    const col = el('div');
    col.appendChild(el('div', 'banner-title', title));
    if (detail) col.appendChild(el('div', 'banner-detail', detail));
    resultBannerEl.appendChild(col);
    if (actionBtn) resultBannerEl.appendChild(actionBtn);
  }

  function renderTrace(steps, total, remainder) {
    clearEl(traceBodyEl);
    if (!steps || steps.length === 0) {
      traceWrapEl.classList.add('hidden');
      return;
    }

    traceFormulaEl.textContent = state.schemeId === 'verhoeff'
      ? 'Final D5 state = ' + remainder + ' (valid when 0)'
      : 'Total = ' + total + ' | ' + total + ' mod ' + (state.schemeId === 'isbn10' ? 11 : 10) + ' = ' + remainder;

    for (const s of steps) {
      const tr = el('tr', s.isCheckDigit ? 'check-row' : '');
      const digitTd = el('td', 'mono', s.char);
      if (s.isCheckDigit) digitTd.appendChild(el('span', 'check-tag', 'CHECK'));
      tr.append(
        el('td', 'mono', s.index + 1),
        digitTd,
        el('td', 'mono', s.rule),
        el('td', 'mono', s.contribution),
        el('td', 'mono', s.runningTotal)
      );
      if (typeof tr.addEventListener === 'function') {
        const highlightRow = () => {
          if (labStageCtrl && typeof labStageCtrl.setHighlight === 'function') {
            labStageCtrl.setHighlight(s.index, 'caught');
          }
        };
        tr.addEventListener('mouseenter', highlightRow);
        tr.addEventListener('click', highlightRow);
      }
      traceBodyEl.appendChild(tr);
    }
    traceWrapEl.classList.remove('hidden');
  }

  function resetOutput(simMsg, keepBanner) {
    if (!keepBanner) {
      resultBannerEl.classList.add('hidden');
      traceWrapEl.classList.add('hidden');
    }
    state.lastValid = null;
    state.lastSim = null;
    simResultsEl.classList.add('hidden');
    simNoticeEl.textContent = simMsg;
    simNoticeEl.classList.remove('hidden');
  }

  function handleSubmit() {
    const raw = inputEl.value.trim();
    if (!raw) {
      showBanner('alert', 'Input required', 'Enter a barcode, card number, ISBN-10, or numeric ID to validate.');
      return resetOutput('Verify or compute a valid number above to run the typing-error simulation.', true);
    }

    if (state.mode === 'verify') {
      const res = schemes.verify(state.schemeId, raw);
      if (!res.formatOk) {
        showBanner('alert', 'Invalid format', res.error);
        traceWrapEl.classList.add('hidden');
        return resetOutput('Fix the input format above to run the typing-error suite.', true);
      }
      renderTrace(res.steps, res.total, res.remainder);

      if (res.valid) {
        showBanner('valid', '■ Valid — ' + res.variant + ' (' + res.normalized + ')',
          'Check digit "' + res.actualCheckDigit + '" matches expected "' + res.expectedCheckDigit + '".');
        if (labStageCtrl) labStageCtrl.setHighlight(res.steps.length - 1, 'caught');
        state.lastValid = res.normalized;
        runSimulation(res.normalized);
      } else {
        const fixed = res.payload + res.expectedCheckDigit;
        const fixBtn = el('button', 'btn btn-ghost btn-sm', 'Use valid check digit (' + res.expectedCheckDigit + ')');
        fixBtn.id = 'use-valid-check-btn';
        fixBtn.type = 'button';
        fixBtn.addEventListener('click', () => {
          inputEl.value = fixed;
          handleSubmit();
        });
        if (labStageCtrl) labStageCtrl.setHighlight(res.steps.length - 1, 'slipped');
        showBanner('alert', '□ Mismatch — expected ' + res.expectedCheckDigit + ', got ' + res.actualCheckDigit,
          res.variant + ' (' + res.normalized + ') failed check-digit validation (repaired: ' + fixed + '; changing the check digit does not verify the payload itself).', fixBtn);
        resetOutput('Current number has a check-digit mismatch. Click "Use valid check digit" above to simulate typing mistakes.', true);
      }
      return;
    }

    const calc = schemes.computeCheckDigit(state.schemeId, raw);
    if (!calc.ok) {
      showBanner('alert', 'Cannot compute check digit', calc.error);
      traceWrapEl.classList.add('hidden');
      return resetOutput('Provide a valid payload above to compute and test a number.', true);
    }

    const verifyBtn = el('button', 'btn btn-ghost btn-sm', 'Verify & Simulate ' + calc.fullNumber);
    verifyBtn.type = 'button';
    verifyBtn.addEventListener('click', () => {
      inputEl.value = calc.fullNumber;
      setMode('verify');
    });
    showBanner('valid', 'Computed check digit: ' + calc.checkDigit,
      'Payload ' + calc.payload + ' -> Complete valid number: ' + calc.fullNumber, verifyBtn);

    const verified = schemes.verify(state.schemeId, calc.fullNumber);
    renderTrace(verified.steps, verified.total, verified.remainder);
    state.lastValid = calc.fullNumber;
    runSimulation(calc.fullNumber);
  }

  function runSimulation(validNumber) {
    const cats = selectedCategories();
    if (cats.length === 0) {
      resetOutput('Select at least one error class above to run the simulation.', true);
      state.lastValid = validNumber;
      return;
    }
    const sim = simulator.simulateErrors(state.schemeId, validNumber, { categories: cats });
    if (!sim.ok) return resetOutput(sim.error, true);

    state.lastSim = sim;
    state.reportFilter = 'all';
    simNoticeEl.classList.add('hidden');
    simResultsEl.classList.remove('hidden');
    if (labStageCtrl && typeof labStageCtrl.setHighlight === 'function') {
      labStageCtrl.setHighlight(0, sim.totalSlipped > 0 ? 'slipped' : 'caught');
    }
    renderSimulation(sim);
  }

  function renderSimulation(sim) {
    clearEl(simKpisEl);
    [
      ['Valid Base Number', sim.normalized, ''],
      ['Mistakes Tested', sim.totalTested, ''],
      ['Caught by Check Digit', sim.totalCaught + ' (' + pct(sim.overallCatchRate) + ')', 'accent'],
      ['Went Unnoticed', sim.totalSlipped, sim.totalSlipped > 0 ? 'alert' : 'accent']
    ].forEach(([label, val, cls]) => {
      const box = el('div', 'kpi');
      box.append(el('div', 'kpi-label', label), el('div', 'kpi-val ' + cls, val));
      simKpisEl.appendChild(box);
    });

    clearEl(simBreakdownBodyEl);
    const activeCats = selectedCategories();
    for (const c of Object.values(sim.categories)) {
      if (c.tested === 0 && !activeCats.includes(c.id)) continue;
      const tr = el('tr');
      const nameTd = el('td');
      nameTd.appendChild(el('strong', '', c.label));
      const barTd = el('td');
      if (c.tested > 0) {
        const track = el('div', 'bar-track');
        const fill = el('div', 'bar-fill');
        fill.style.width = Math.max(0, Math.min(100, c.catchRate)) + '%';
        track.appendChild(fill);
        barTd.appendChild(track);
      } else {
        barTd.textContent = 'no matching pairs';
        barTd.className = 'muted-cell';
      }
      tr.append(nameTd, el('td', 'num', c.tested), el('td', 'num', c.caught),
        el('td', 'num', c.slipped), el('td', 'num', pct(c.catchRate)), barTd);
      simBreakdownBodyEl.appendChild(tr);
    }

    renderReport(sim);
  }

  function renderReport(sim) {
    const isSlipped = state.reportView === 'slipped';
    viewSlippedBtnEl.classList.toggle('active', isSlipped);
    viewSlippedBtnEl.setAttribute('aria-selected', isSlipped ? 'true' : 'false');
    viewCaughtBtnEl.classList.toggle('active', !isSlipped);
    viewCaughtBtnEl.setAttribute('aria-selected', !isSlipped ? 'true' : 'false');
    viewSlippedBtnEl.textContent = 'Unnoticed (' + sim.totalSlipped + ')';
    viewCaughtBtnEl.textContent = 'Caught (' + sim.totalCaught + ')';

    clearEl(reportFilterPillsEl);
    const total = isSlipped ? sim.totalSlipped : sim.caughtPreview.length;
    const pills = [['all', (isSlipped ? 'All' : 'Sample') + ' (' + total + ')']];
    for (const c of Object.values(sim.categories)) {
      const n = isSlipped ? c.slipped : c.caughtExamples.length;
      if (n > 0) pills.push([c.id, c.shortLabel + ' (' + n + ')']);
    }
    pills.forEach(([id, label]) => {
      const btn = el('button', 'pill-btn' + (state.reportFilter === id ? ' active' : ''), label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        state.reportFilter = id;
        renderReport(sim);
      });
      reportFilterPillsEl.appendChild(btn);
    });

    clearEl(reportListEl);
    const source = isSlipped ? sim.slipped : sim.caughtPreview;
    const items = state.reportFilter === 'all' ? source : source.filter((x) => x.category === state.reportFilter);
    if (items.length === 0) {
      reportListEl.appendChild(el('div', 'empty-state',
        isSlipped ? 'Zero simulated errors slipped through in this selection.' : 'No caught examples in this category.'));
      return;
    }

    for (const item of items) {
      const card = el('div', 'report-item' + (isSlipped ? '' : ' caught-item'));
      const left = el('div', 'report-main');
      const top = el('div', 'report-top');

      const code = el('span', 'diff-code');
      const hits = new Set(item.positions);
      for (let i = 0; i < item.mutated.length; i++) {
        code.appendChild(hits.has(i)
          ? el('span', isSlipped ? 'diff-hit' : 'diff-hit-caught', item.mutated[i])
          : document.createTextNode(item.mutated[i]));
      }
      top.append(
        code,
        el('span', 'cat-badge', (isSlipped ? '□ Slipped' : '■ Caught') + ' · ' + item.categoryLabel),
        el('span', 'report-desc', item.description)
      );

      const reason = isSlipped
        ? item.reason
        : (item.caughtBy === 'format'
            ? 'Rejected immediately by format validation.'
            : 'Rejected by check digit (remainder ' + item.remainder + ' != 0).');
      left.append(top, el('p', 'report-reason', reason));

      const inspectBtn = el('button', 'btn btn-ghost btn-sm', 'Inspect in verifier');
      inspectBtn.type = 'button';
      inspectBtn.addEventListener('click', () => {
        inputEl.value = item.mutated;
        setMode('verify');
        inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });

      card.append(left, inspectBtn);
      reportListEl.appendChild(card);
    }
  }

  modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  [viewSlippedBtnEl, viewCaughtBtnEl].forEach((b) => b.addEventListener('click', () => {
    state.reportView = b.dataset.view;
    state.reportFilter = 'all';
    if (state.lastSim) renderReport(state.lastSim);
  }));
  $('validator-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSubmit();
  });
  $('clear-btn').addEventListener('click', () => {
    inputEl.value = '';
    resetOutput('Verify or compute a valid number above to run the typing-error simulation.');
    inputEl.focus();
  });
  $('run-sim-btn').addEventListener('click', () => {
    if (state.lastValid) runSimulation(state.lastValid);
    else handleSubmit();
  });

  let labStageCtrl = null;

  function initLabStage() {
    if (!labStageEl) return;
    const reduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const isNarrow = window.innerWidth <= 768;
    if (!isNarrow && window.LabScene3D && window.THREE) {
      const s3d = window.LabScene3D.createShared3D({ reducedMotion: reduced });
      if (s3d) {
        labStageCtrl = s3d.initAmbientField('lab', labStageEl, { mode: state.schemeId, count: 640 });
        s3d.ensureLoop();
        return;
      }
    }
    if (window.LabFallback2D) {
      labStageCtrl = window.LabFallback2D.createFallback2D().mountAmbientField(labStageEl, state.schemeId);
    }
  }

  initLabStage();
  renderToggles();
  renderSchemes();
})();
