/**
 * Landing page controller (Phases 2–4: preloader, rAF scroll progress, Hero 3D lattice,
 * Blind Spots pinned scroll scene, runtime counters, Four-Scheme machine, and Web Audio).
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const preloaderEl = $('preloader');
  const preloaderPctEl = $('preloader-pct');
  const preloaderFillEl = $('preloader-bar-fill');
  const preloaderStatusEl = $('preloader-status');
  const progressFillEl = $('scroll-progress-fill');
  const audioToggleEl = $('audio-toggle');
  const heroStageEl = $('hero-stage');
  const heroModeEl = $('hero-renderer-mode');
  const countersStageEl = $('counters-stage');
  const machineStageEl = $('machine-stage');
  const ctaStageEl = $('cta-stage');

  const blindTrackEl = $('blind-scroll-track');
  const blindStepBarEl = $('blind-step-bar');
  const blindStageEl = $('blind-spots-stage');
  const blindDigitsEl = $('blind-digits');
  const blindTotalEl = $('blind-total');
  const blindRemEl = $('blind-remainder');
  const blindVerdictEl = $('blind-verdict');
  const blindExplEl = $('blind-explanation');
  const blindDescEl = $('blind-mutation-desc');

  const countersSectionEl = $('counters');
  const machineTabsEl = $('machine-tabs');
  const machineTrackEl = $('machine-track');
  const machineSpecLabelEl = $('machine-specimen-label');
  const pipeDigitEl = $('pipe-digit');
  const pipeGateLabelEl = $('pipe-gate-label');
  const pipeGateEl = $('pipe-gate');
  const pipeContribLabelEl = $('pipe-contrib-label');
  const pipeContribEl = $('pipe-contrib');
  const pipeTotalLabelEl = $('pipe-total-label');
  const pipeTotalEl = $('pipe-total');
  const pipeModEl = $('pipe-mod');

  const navLinks = Array.from(document.querySelectorAll('.top-nav .nav-link[href^="#"]'));
  const sections = navLinks
    .map((a) => document.getElementById(a.getAttribute('href').slice(1)))
    .filter(Boolean);

  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const audio = window.LabAudio ? window.LabAudio.createAudioEngine() : null;

  let blindSteps = [];
  let blindSceneCtrl = null;
  let heroSceneCtrl = null;
  let countersStageCtrl = null;
  let machineStageCtrl = null;
  let ctaStageCtrl = null;
  let shared3D = null;
  let manualStepOverride = null;
  let lastRenderedStep = -1;

  let machines = [];
  let activeMachineIdx = 0;
  let machineStepIdx = 0;
  let machineTimer = null;
  let machineSpeed = 1;

  function setProgress(pct, status) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (preloaderPctEl) preloaderPctEl.textContent = clamped + '%';
    if (preloaderFillEl) preloaderFillEl.style.width = clamped + '%';
    if (preloaderStatusEl && status) preloaderStatusEl.textContent = status;
  }

  function renderBlindReadout(step) {
    if (!step || !blindDigitsEl) return;
    blindDigitsEl.innerHTML = '';
    const hits = new Set(step.positions);
    const hitClass = step.valid ? 'digit-hit-slipped' : 'digit-hit-caught';

    for (let i = 0; i < step.mutated.length; i++) {
      if (hits.has(i)) {
        const s = document.createElement('span');
        s.className = hitClass;
        s.textContent = step.mutated[i];
        blindDigitsEl.appendChild(s);
      } else {
        blindDigitsEl.appendChild(document.createTextNode(step.mutated[i]));
      }
    }

    blindTotalEl.textContent = String(step.total);
    blindRemEl.textContent = step.total + ' mod ' + step.modulus + ' = ' + step.remainder;
    blindVerdictEl.innerHTML = '';
    const cue = document.createElement('span');
    cue.className = step.valid ? 'cue-slipped' : 'cue-caught';
    cue.setAttribute('aria-hidden', 'true');
    blindVerdictEl.appendChild(cue);
    blindVerdictEl.appendChild(document.createTextNode(step.valid ? 'Slipped' : 'Caught'));
    blindVerdictEl.className = 'readout-val ' + (step.valid ? 'is-slipped' : 'is-caught');
    blindExplEl.textContent = step.reason;
    blindDescEl.textContent = step.description;
  }

  function wireTablistArrows(container, selector) {
    if (!container) return;
    container.addEventListener('keydown', function (e) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const tabs = Array.from(container.querySelectorAll(selector));
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0) return;
      e.preventDefault();
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      tabs[next].focus();
      tabs[next].click();
    });
  }

  function buildBlindButtons(steps) {
    if (!blindStepBarEl) return;
    blindStepBarEl.innerHTML = '';
    steps.forEach(function (step, idx) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'blind-step-btn' + (idx === 0 ? ' active' : '') + (step.valid ? ' is-slipped' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
      btn.textContent = step.title;
      btn.addEventListener('click', function () {
        manualStepOverride = idx;
        applyBlindStep(idx, 1);
        if (blindTrackEl && window.innerWidth >= 860 && !reducedMotion) {
          const totalTravel = Math.max(1, blindTrackEl.offsetHeight - window.innerHeight);
          const count = Math.max(1, blindSteps.length);
          const targetY = blindTrackEl.offsetTop + ((idx + 0.72) / count) * totalTravel;
          window.scrollTo({ top: targetY, behavior: 'smooth' });
        }
      });
      blindStepBarEl.appendChild(btn);
    });
    wireTablistArrows(blindStepBarEl, '.blind-step-btn');
  }

  function applyBlindStep(stepIdx, localProgress) {
    const step = blindSteps[stepIdx];
    if (!step) return;

    if (blindSceneCtrl && typeof blindSceneCtrl.setStepState === 'function') {
      blindSceneCtrl.setStepState(stepIdx, localProgress);
      if (shared3D && reducedMotion) shared3D.renderOnce();
    }

    if (lastRenderedStep !== stepIdx) {
      lastRenderedStep = stepIdx;
      renderBlindReadout(step);
      if (audio) audio.ping(step.motion === 'swap' ? 'swap' : (step.valid ? 'slipped' : 'caught'));
      const btns = blindStepBarEl ? blindStepBarEl.querySelectorAll('.blind-step-btn') : [];
      btns.forEach(function (b, i) {
        const active = i === stepIdx;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }
  }

  // --- Section 3: Runtime Counters ---
  function initCounters(counters) {
    if (!countersSectionEl || !counters) return;
    $('spec-single').textContent = counters.singleDigitSpecimen;
    $('spec-gs1-adj').textContent = counters.gs1AdjacentSpecimen;
    $('spec-verhoeff-adj').textContent = counters.verhoeffAdjacentSpecimen;

    const targets = [
      { valEl: $('cnt-single'), barEl: $('bar-single'), target: counters.singleDigitCatchRate },
      { valEl: $('cnt-gs1-adj'), barEl: $('bar-gs1-adj'), target: counters.gs1AdjacentCatchRate },
      { valEl: $('cnt-verhoeff-adj'), barEl: $('bar-verhoeff-adj'), target: counters.verhoeffAdjacentCatchRate }
    ];

    let animated = false;
    function showFinal() {
      animated = true;
      targets.forEach(function (t) {
        t.valEl.textContent = t.target.toFixed(1) + '%';
        t.barEl.style.width = t.target.toFixed(1) + '%';
      });
    }

    function animateIn() {
      if (animated) return;
      animated = true;
      if (reducedMotion) return showFinal();

      const start = performance.now();
      const duration = 900;
      function frame(now) {
        const u = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - u, 3);
        targets.forEach(function (t) {
          const cur = t.target * eased;
          t.valEl.textContent = cur.toFixed(1) + '%';
          t.barEl.style.width = cur.toFixed(1) + '%';
        });
        if (u < 1) window.requestAnimationFrame(frame);
      }
      window.requestAnimationFrame(frame);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(function (entries) {
        if (entries[0] && entries[0].isIntersecting) {
          animateIn();
          io.disconnect();
        }
      }, { threshold: 0.25 });
      io.observe(countersSectionEl);
    } else {
      showFinal();
    }
  }

  // --- Section 4: Four Schemes "Inside the Machine" ---
  function renderMachineFrame() {
    const m = machines[activeMachineIdx];
    if (!m || !machineTrackEl) return;

    const orderIdx = m.id === 'verhoeff'
      ? m.steps.length - 1 - machineStepIdx
      : machineStepIdx;
    const step = m.steps[orderIdx];
    const visitedSet = new Set();
    for (let k = 0; k <= machineStepIdx; k++) {
      visitedSet.add(m.id === 'verhoeff' ? m.steps.length - 1 - k : k);
    }

    machineSpecLabelEl.textContent = m.label + ' · ' + m.variant;
    machineTrackEl.innerHTML = '';

    for (let i = 0; i < m.steps.length; i++) {
      const cell = document.createElement('div');
      const isCur = i === orderIdx;
      const isDone = visitedSet.has(i) && !isCur;
      cell.className = 'm-cell' + (isCur ? ' is-active' : isDone ? ' is-done' : '');

      const idxSpan = document.createElement('span');
      idxSpan.className = 'm-cell-idx';
      idxSpan.textContent = String(i + 1);
      cell.appendChild(idxSpan);
      cell.appendChild(document.createTextNode(m.steps[i].char));
      machineTrackEl.appendChild(cell);
    }

    pipeDigitEl.textContent = step.char + ' (pos ' + (step.index + 1) + ')';
    if (m.mode === 'table') {
      pipeGateLabelEl.textContent = 'Perm P[pos][d]';
      pipeContribLabelEl.textContent = 'Cayley D[c][p]';
      pipeTotalLabelEl.textContent = 'Dihedral state c';
      pipeGateEl.textContent = step.rule;
      pipeContribEl.textContent = 'c -> ' + step.contribution;
      pipeTotalEl.textContent = 'state = ' + step.runningTotal;
      pipeModEl.textContent = machineStepIdx === m.steps.length - 1
        ? (m.remainder === 0 ? '■ D5 = 0 (Valid)' : '□ D5 != 0')
        : 'in progress';
    } else {
      pipeGateLabelEl.textContent = 'Weight gate';
      pipeContribLabelEl.textContent = 'Contribution';
      pipeTotalLabelEl.textContent = 'Running total';
      pipeGateEl.textContent = step.rule;
      pipeContribEl.textContent = '+' + step.contribution;
      pipeTotalEl.textContent = String(step.runningTotal);
      pipeModEl.textContent = machineStepIdx === m.steps.length - 1
        ? (m.remainder === 0 ? '■ ' : '□ ') + m.total + ' mod ' + m.modulus + ' = ' + m.remainder
        : 'mod ' + m.modulus;
    }

    const pipeEl = $('machine-pipeline');
    if (pipeEl && !reducedMotion) {
      pipeEl.classList.remove('is-pulsing');
      void pipeEl.offsetWidth;
      pipeEl.classList.add('is-pulsing');
    }
  }

  function pauseMachine() {
    if (machineTimer !== null) {
      window.clearInterval(machineTimer);
      machineTimer = null;
    }
  }

  function stepMachine() {
    const m = machines[activeMachineIdx];
    if (!m) return;
    machineStepIdx = (machineStepIdx + 1) % m.steps.length;
    renderMachineFrame();
    if (audio) audio.ping('step');
  }

  function playMachine() {
    pauseMachine();
    if (reducedMotion) {
      const m = machines[activeMachineIdx];
      machineStepIdx = m ? m.steps.length - 1 : 0;
      renderMachineFrame();
      return;
    }
    const intervalMs = Math.round(650 / machineSpeed);
    machineTimer = window.setInterval(stepMachine, intervalMs);
  }

  function initMachines(list) {
    machines = list;
    if (!machineTabsEl) return;
    machineTabsEl.innerHTML = '';

    machines.forEach(function (m, idx) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'machine-tab' + (idx === 0 ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
      btn.textContent = m.name;
      btn.addEventListener('click', function () {
        pauseMachine();
        activeMachineIdx = idx;
        machineStepIdx = 0;
        machineTabsEl.querySelectorAll('.machine-tab').forEach(function (t, j) {
          t.classList.toggle('active', j === idx);
          t.setAttribute('aria-selected', j === idx ? 'true' : 'false');
        });
        if (machineStageCtrl && typeof machineStageCtrl.setMode === 'function') {
          machineStageCtrl.setMode(m.id);
        }
        if (audio) audio.ping('transition');
        renderMachineFrame();
      });
      machineTabsEl.appendChild(btn);
    });

    wireTablistArrows(machineTabsEl, '.machine-tab');

    const playBtn = $('machine-play');
    const pauseBtn = $('machine-pause');
    const prevBtn = $('machine-prev');
    const stepBtn = $('machine-step');
    if (playBtn) playBtn.addEventListener('click', playMachine);
    if (pauseBtn) pauseBtn.addEventListener('click', pauseMachine);
    if (prevBtn) prevBtn.addEventListener('click', function () {
      pauseMachine();
      const m = machines[activeMachineIdx];
      if (!m) return;
      machineStepIdx = (machineStepIdx - 1 + m.steps.length) % m.steps.length;
      renderMachineFrame();
      if (audio) audio.ping('step');
    });
    if (stepBtn) stepBtn.addEventListener('click', function () {
      pauseMachine();
      stepMachine();
    });

    document.querySelectorAll('.pill-speed').forEach(function (btn) {
      btn.addEventListener('click', function () {
        machineSpeed = Number(btn.dataset.speed) || 1;
        document.querySelectorAll('.pill-speed').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        if (machineTimer !== null) playMachine();
      });
    });

    renderMachineFrame();
  }

  const methodSpecEl = $('method-specimen');
  const methodCountsEl = $('method-counts');
  const methodPayloadEl = $('method-payload');
  const methodCompareBodyEl = $('method-compare-body');

  function initMethod(report) {
    if (!report || !methodCountsEl || !methodCompareBodyEl) return;
    if (methodSpecEl) methodSpecEl.textContent = report.specimenLabel + ' · ' + report.totalMutations + ' total';
    if (methodPayloadEl) methodPayloadEl.textContent = 'Payload ' + report.payload;

    const maxTested = Math.max(1, ...report.classes.map((c) => c.tested));
    methodCountsEl.innerHTML = '';
    for (const c of report.classes) {
      const row = document.createElement('div');
      row.className = 'method-row';

      const name = document.createElement('span');
      name.textContent = c.shortLabel;

      const bar = document.createElement('div');
      bar.className = 'method-row-bar';
      const fill = document.createElement('div');
      fill.className = 'method-row-fill';
      fill.style.width = ((c.tested / maxTested) * 100).toFixed(1) + '%';
      bar.appendChild(fill);

      const num = document.createElement('span');
      num.className = 'method-row-num';
      num.textContent = c.caught + '/' + c.tested + ' caught';

      row.append(name, bar, num);
      methodCountsEl.appendChild(row);
    }

    methodCompareBodyEl.innerHTML = '';
    const best = {
      singleRate: Math.max(...report.comparison.map((x) => x.singleRate ?? -1)),
      adjacentRate: Math.max(...report.comparison.map((x) => x.adjacentRate ?? -1)),
      jumpRate: Math.max(...report.comparison.map((x) => x.jumpRate ?? -1)),
      overallRate: Math.max(...report.comparison.map((x) => x.overallRate ?? -1))
    };

    for (const r of report.comparison) {
      const tr = document.createElement('tr');
      const fmt = (v) => (v === null ? 'n/a' : v.toFixed(1) + '%');

      const nameTd = document.createElement('td');
      nameTd.textContent = r.name;
      tr.appendChild(nameTd);

      const codeTd = document.createElement('td');
      codeTd.className = 'mono';
      codeTd.textContent = r.fullNumber;
      tr.appendChild(codeTd);

      for (const key of ['singleRate', 'adjacentRate', 'jumpRate', 'overallRate']) {
        const val = r[key];
        const td = document.createElement('td');
        const isBest = val !== null && Math.abs(val - best[key]) < 0.05;
        td.className = val === null ? 'num' : val >= 99.95 ? 'num is-perfect' : 'num is-gap';

        if (isBest) {
          const cue = document.createElement('span');
          cue.className = 'cue-caught';
          cue.title = 'Best in column';
          cue.setAttribute('aria-hidden', 'true');
          td.appendChild(cue);
          td.appendChild(document.createTextNode(' '));
        }
        td.appendChild(document.createTextNode(fmt(val)));
        tr.appendChild(td);
      }
      methodCompareBodyEl.appendChild(tr);
    }
  }

  function initVisualStages(lattice, steps) {
    const isNarrow = window.innerWidth <= 768;
    const lowPower = navigator.connection && navigator.connection.saveData;

    if (!isNarrow && !lowPower && window.LabScene3D && window.THREE) {
      shared3D = window.LabScene3D.createShared3D({ reducedMotion: reducedMotion });
    }

    if (shared3D) {
      if (heroStageEl) heroSceneCtrl = shared3D.initHero(heroStageEl, lattice);
      if (blindStageEl) blindSceneCtrl = shared3D.initBlindSpots(blindStageEl, steps);
      if (countersStageEl) countersStageCtrl = shared3D.initAmbientField('counters', countersStageEl, { mode: 'wave', count: 720 });
      if (machineStageEl) machineStageCtrl = shared3D.initAmbientField('machine', machineStageEl, { mode: 'luhn', count: 640 });
      if (ctaStageEl) ctaStageCtrl = shared3D.initAmbientField('cta', ctaStageEl, { mode: 'lattice', count: 720 });
      if (heroModeEl) heroModeEl.textContent = reducedMotion ? 'WebGL (static)' : 'WebGL · 60fps cap';
      shared3D.ensureLoop();
      return;
    }

    if (window.LabFallback2D) {
      const fb = window.LabFallback2D.createFallback2D();
      if (heroStageEl) heroSceneCtrl = fb.mountHero(heroStageEl, lattice);
      if (blindStageEl) blindSceneCtrl = fb.mountBlindSpots(blindStageEl, steps);
      if (countersStageEl) countersStageCtrl = fb.mountAmbientField(countersStageEl, 'wave');
      if (machineStageEl) machineStageCtrl = fb.mountAmbientField(machineStageEl, 'luhn');
      if (ctaStageEl) ctaStageCtrl = fb.mountAmbientField(ctaStageEl, 'lattice');
      if (heroModeEl) heroModeEl.textContent = '2D Canvas';
    }
  }

  async function runCalibration() {
    if (reducedMotion && preloaderEl) {
      preloaderEl.classList.add('is-done');
      preloaderEl.setAttribute('aria-hidden', 'true');
    }

    setProgress(15, 'Loading typography...');
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    setProgress(40, 'Sampling number-space lattice...');
    if (!window.ValidatorSchemes || !window.ValidatorSimulator || !window.LabSpecimens) {
      setProgress(100, 'Engine modules missing.');
      return;
    }

    const lattice = window.LabSpecimens.sampleNumberSpaceLattice(12, 10, 12);

    setProgress(65, 'Computing catch rates...');
    blindSteps = window.LabSpecimens.buildBlindSpotSteps();
    const counters = window.LabSpecimens.computeRuntimeCounters();

    setProgress(85, 'Tracing scheme machines...');
    const machineData = window.LabSpecimens.buildSchemeMachines();
    const methodReport = window.LabSpecimens.buildMethodReport('482910537');

    buildBlindButtons(blindSteps);
    initVisualStages(lattice, blindSteps);
    applyBlindStep(0, 1);
    initCounters(counters);
    initMachines(machineData);
    initMethod(methodReport);

    setProgress(100, 'Calibration complete.');
    if (preloaderEl) {
      preloaderEl.classList.add('is-done');
      preloaderEl.setAttribute('aria-hidden', 'true');
    }
  }

  // Active nav anchor via IntersectionObserver (avoids layout reads on scroll)
  if (typeof IntersectionObserver !== 'undefined' && sections.length > 0) {
    const navIo = new IntersectionObserver(function (entries) {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = entry.target.id;
        for (const link of navLinks) {
          link.classList.toggle('active', link.getAttribute('href').slice(1) === id);
        }
      }
    }, { rootMargin: '-35% 0px -55% 0px', threshold: 0.01 });
    sections.forEach((sec) => navIo.observe(sec));
  }

  let scrollQueued = false;
  function updateScroll() {
    scrollQueued = false;
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    if (progressFillEl) {
      progressFillEl.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
    }
    if (heroSceneCtrl && typeof heroSceneCtrl.setScrollMorph === 'function') {
      heroSceneCtrl.setScrollMorph(ratio);
    }

    if (blindTrackEl && blindSteps.length >= 4 && window.innerWidth >= 860 && !reducedMotion) {
      const rect = blindTrackEl.getBoundingClientRect();
      const totalTravel = Math.max(1, blindTrackEl.offsetHeight - window.innerHeight);
      const traveled = Math.max(0, Math.min(totalTravel, -rect.top));

      if (traveled > 0 && traveled < totalTravel) {
        manualStepOverride = null;
      }

      if (manualStepOverride === null) {
        const count = blindSteps.length;
        const norm = traveled / totalTravel;
        const scaled = norm * count;
        const stepIdx = Math.min(count - 1, Math.floor(scaled));
        const localProgress = stepIdx === count - 1 && norm >= 0.99 ? 1 : Math.min(1, (scaled - stepIdx) * 1.45);
        applyBlindStep(stepIdx, localProgress);
      }
    }
  }

  window.addEventListener('scroll', function () {
    if (!scrollQueued) {
      scrollQueued = true;
      window.requestAnimationFrame(updateScroll);
    }
  }, { passive: true });

  if (audioToggleEl) {
    audioToggleEl.addEventListener('click', function () {
      const nextOn = audioToggleEl.getAttribute('aria-pressed') !== 'true';
      if (audio) audio.setEnabled(nextOn);
      audioToggleEl.setAttribute('aria-pressed', nextOn ? 'true' : 'false');
      const labelEl = $('audio-label');
      if (labelEl) labelEl.textContent = nextOn ? 'Audio: ON' : 'Audio: OFF';
    });
  }

  updateScroll();
  runCalibration();
})();
