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
  let lastRenderedStep = -1;

  let machines = [];
  let activeMachineIdx = 0;
  let machineStepIdx = 0;
  let machineTimer = null;
  let machineSpeed = 1;

  const motion = window.LabMotion || null;
  const preloaderRingEl = preloaderEl ? preloaderEl.querySelector('.preloader-ring') : null;
  const enterWrapEl = $('preloader-enter-wrap');
  const enterBtnEl = $('preloader-enter');
  const enterSoundBtnEl = $('preloader-enter-sound');
  const enterOrbEl = $('preloader-enter-orb');
  const heroStageDescEl = $('hero-stage-desc');
  const inertTargets = ['top-nav', 'main-content', 'site-footer']
    .map((id) => $(id))
    .concat(Array.from(document.querySelectorAll('.audio-dock, .skip-link')))
    .filter(Boolean);

  function setProgress(pct, status) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (preloaderPctEl) preloaderPctEl.textContent = clamped + '%';
    // ring path uses pathLength=100, so the dash offset is the remaining share
    if (preloaderFillEl) preloaderFillEl.style.strokeDashoffset = String(100 - clamped);
    if (preloaderRingEl) preloaderRingEl.setAttribute('aria-valuenow', String(clamped));
    if (preloaderStatusEl && status) preloaderStatusEl.textContent = status;
  }

  function nextFrame() {
    return new Promise(function (resolve) {
      if (reducedMotion) return resolve();
      window.requestAnimationFrame(function () { window.setTimeout(resolve, 90); });
    });
  }

  function setPageInert(on) {
    inertTargets.forEach(function (el) {
      if (on) el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    });
    document.body.classList.toggle('is-locked', on);
  }

  // Round enter orb drifts toward the cursor within a 40px radius (desktop, motion OK)
  function wireEnterOrb() {
    if (!enterOrbEl || reducedMotion || !window.matchMedia('(pointer: fine)').matches) return;
    const RADIUS = 40;
    const pos = { x: 0, y: 0, tx: 0, ty: 0 };
    let raf = null;
    function loop() {
      pos.x += (pos.tx - pos.x) * 0.14;
      pos.y += (pos.ty - pos.y) * 0.14;
      enterOrbEl.style.transform = 'translate3d(' + pos.x.toFixed(2) + 'px,' + pos.y.toFixed(2) + 'px,0)';
      if (Math.abs(pos.tx - pos.x) > 0.1 || Math.abs(pos.ty - pos.y) > 0.1) raf = window.requestAnimationFrame(loop);
      else raf = null;
    }
    preloaderEl.addEventListener('pointermove', function (e) {
      const r = enterOrbEl.getBoundingClientRect();
      const cx = r.left + r.width / 2 - pos.x;
      const cy = r.top + r.height / 2 - pos.y;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > RADIUS) {
        dx = (dx / d) * RADIUS;
        dy = (dy / d) * RADIUS;
      }
      pos.tx = dx;
      pos.ty = dy;
      if (raf === null) raf = window.requestAnimationFrame(loop);
    });
    preloaderEl.addEventListener('pointerleave', function () {
      pos.tx = 0;
      pos.ty = 0;
      if (raf === null) raf = window.requestAnimationFrame(loop);
    });
  }

  function setAudio(on) {
    if (audio) audio.setEnabled(on);
    if (audioToggleEl) audioToggleEl.setAttribute('aria-pressed', on ? 'true' : 'false');
    const labelEl = $('audio-label');
    if (labelEl) labelEl.textContent = on ? 'Audio: ON' : 'Audio: OFF';
  }

  function revealHero() {
    const titleEl = $('hero-heading');
    if (!motion || !titleEl) return;
    const words = titleEl.querySelectorAll('.rv-inner').length;
    motion.reveal(titleEl);
    // kicker, lead, CTAs, legend and meta fade in after the statement lands
    const after = reducedMotion ? 0 : 520 + words * motion.STAGGER_MS;
    Array.from(document.querySelectorAll('#hero [data-fade]')).forEach(function (el, i) {
      el.style.setProperty('--fade-delay', (after + i * 90) + 'ms');
      motion.reveal(el);
    });
  }

  function enterSite(withSound) {
    if (!preloaderEl || preloaderEl.classList.contains('is-done')) return;
    if (withSound) setAudio(true);
    preloaderEl.classList.add('is-done');
    preloaderEl.setAttribute('aria-hidden', 'true');
    setPageInert(false);
    revealHero();
    const heading = $('hero-heading');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
    if (audio && withSound) audio.ping('transition');
  }

  function showEnterChoice() {
    if (!enterWrapEl) return enterSite(false);
    enterWrapEl.hidden = false;
    if (preloaderStatusEl) preloaderStatusEl.textContent = 'Calibration complete. Choose how to enter.';
    if (enterBtnEl) enterBtnEl.focus({ preventScroll: true });
  }

  if (enterBtnEl) enterBtnEl.addEventListener('click', function () { enterSite(false); });
  if (enterOrbEl) enterOrbEl.addEventListener('click', function () { enterSite(false); });
  if (enterSoundBtnEl) enterSoundBtnEl.addEventListener('click', function () { enterSite(true); });
  if (preloaderEl) wireEnterOrb();

  function wireTablistArrows(container, selector) {
    if (!container) return;
    container.addEventListener('keydown', function (e) {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
      const tabs = Array.from(container.querySelectorAll(selector));
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0) return;
      e.preventDefault();
      let next = idx;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      tabs[next].focus();
      tabs[next].click();
    });
  }

  // --- Pinned switch sections: generic scroll-to-step controller ---
  function isPinMode() {
    return !reducedMotion;
  }

  function createPin(trackEl, count, onStep) {
    const stickyEl = trackEl ? trackEl.querySelector('.pin-sticky') : null;
    if (trackEl) trackEl.style.setProperty('--pin-steps', String(count));
    let manual = null; // step chosen via the switch-nav while the scroll catches up
    let pinned = false;

    function metrics() {
      const top = trackEl.getBoundingClientRect().top + window.scrollY;
      const travel = Math.max(1, trackEl.offsetHeight - window.innerHeight);
      return { top: top, travel: travel };
    }

    function update() {
      if (!trackEl || !isPinMode()) return;
      const rect = trackEl.getBoundingClientRect();
      const travel = Math.max(1, trackEl.offsetHeight - window.innerHeight);
      const traveled = -rect.top;
      const nowPinned = traveled >= 0 && traveled <= travel;
      if (nowPinned !== pinned) {
        pinned = nowPinned;
        if (stickyEl) stickyEl.classList.toggle('is-pinned', pinned);
      }
      if (rect.bottom < -50 || rect.top > window.innerHeight + 50) return;
      const norm = Math.max(0, Math.min(1, traveled / travel));
      const scaled = norm * count;
      const idx = Math.min(count - 1, Math.floor(scaled));
      const local = idx === count - 1 && norm >= 0.995 ? 1 : Math.min(1, (scaled - idx) * 1.6);
      if (manual !== null) {
        if (manual === idx) manual = null;
        else return;
      }
      onStep(idx, local, false);
    }

    function jumpTo(idx) {
      onStep(idx, 1, true);
      if (!trackEl || !isPinMode()) return;
      manual = idx;
      const m = metrics();
      // land in the settled part of the step (after its intro motion)
      const y = m.top + ((idx + 0.7) / count) * m.travel;
      if (motion) motion.scrollToY(y);
      else window.scrollTo({ top: y, behavior: 'smooth' });
    }

    return { update: update, jumpTo: jumpTo, isPinned: function () { return pinned; } };
  }

  function setPanelTitles(container, activeIdx) {
    if (!container) return;
    Array.from(container.children).forEach(function (t, i) {
      t.classList.toggle('is-active', i === activeIdx);
      t.classList.toggle('is-past', i < activeIdx);
    });
  }

  function setPinCounter(sectionEl, idx, total) {
    if (!sectionEl) return;
    const now = sectionEl.querySelector('[data-pin-now]');
    const tot = sectionEl.querySelector('[data-pin-total]');
    if (now) now.textContent = String(idx + 1).padStart(2, '0');
    if (tot) tot.textContent = String(total).padStart(2, '0');
  }

  function buildSwitchItem(labelText, idx, active) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'switch-item' + (active ? ' active' : '');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.tabIndex = active ? 0 : -1;
    const dot = document.createElement('span');
    dot.className = 'switch-dot';
    dot.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'switch-label';
    label.textContent = labelText;
    btn.append(dot, label);
    btn.dataset.idx = String(idx);
    return btn;
  }

  function setSwitchActive(container, selector, idx) {
    if (!container) return;
    container.querySelectorAll(selector).forEach(function (b, i) {
      const on = i === idx;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
  }

  function splitStepTitle(title) {
    const m = /^(\([a-z]\))\s*(.*)$/i.exec(title);
    return m ? { letter: m[1], text: m[2] } : { letter: '', text: title };
  }

  function buildTitleEl(letter, text) {
    const h = document.createElement('h3');
    h.className = 'pin-title';
    if (letter) {
      const l = document.createElement('span');
      l.className = 'pin-letter';
      l.textContent = letter;
      h.appendChild(l);
    }
    h.appendChild(document.createTextNode(text));
    return h;
  }

  // --- Section 2: Blind spots (pinned) ---
  const blindSectionEl = $('blind-spots');
  const blindTitlesEl = $('blind-panel-titles');
  const blindStaticEl = $('blind-static');
  const blindStaticListEl = $('blind-static-list');
  let blindPin = null;

  function fillDigits(target, step) {
    target.innerHTML = '';
    const hits = new Set(step.positions);
    const hitClass = step.valid ? 'digit-hit-slipped' : 'digit-hit-caught';
    for (let i = 0; i < step.mutated.length; i++) {
      if (hits.has(i)) {
        const s = document.createElement('span');
        s.className = hitClass;
        s.textContent = step.mutated[i];
        target.appendChild(s);
      } else {
        target.appendChild(document.createTextNode(step.mutated[i]));
      }
    }
  }

  function fillVerdict(target, step) {
    target.innerHTML = '';
    const cue = document.createElement('span');
    cue.className = step.valid ? 'cue-slipped' : 'cue-caught';
    cue.setAttribute('aria-hidden', 'true');
    target.appendChild(cue);
    target.appendChild(document.createTextNode(step.valid ? 'Slipped' : 'Caught'));
    target.className = 'readout-val ' + (step.valid ? 'is-slipped' : 'is-caught');
  }

  function renderBlindReadout(step) {
    if (!step || !blindDigitsEl) return;
    fillDigits(blindDigitsEl, step);
    blindTotalEl.textContent = String(step.total);
    blindRemEl.textContent = step.total + ' mod ' + step.modulus + ' = ' + step.remainder;
    fillVerdict(blindVerdictEl, step);
    blindExplEl.textContent = step.reason;
    blindDescEl.textContent = step.description;
  }

  function buildBlindStatic(steps) {
    if (!blindStaticListEl) return;
    blindStaticListEl.innerHTML = '';
    steps.forEach(function (step) {
      const fig = document.createElement('figure');
      fig.className = 'static-fig';
      const title = document.createElement('h3');
      title.className = 'static-fig-title';
      title.textContent = step.title;

      const blocks = document.createElement('div');
      blocks.className = 'fallback-blocks';
      blocks.setAttribute('aria-hidden', 'true');
      const hits = new Set(step.positions);
      const cls = step.valid ? 'is-slipped' : 'is-caught';
      for (let i = 0; i < step.mutated.length; i++) {
        const cell = document.createElement('div');
        cell.className = 'fb-block' + (hits.has(i) ? ' ' + cls : '');
        cell.textContent = step.mutated[i];
        blocks.appendChild(cell);
      }
      const gate = document.createElement('div');
      gate.className = 'fb-gate ' + cls;
      gate.textContent = step.valid ? '\u25A1 Slipped' : '\u25A0 Caught';
      blocks.appendChild(gate);

      const grid = document.createElement('div');
      grid.className = 'blind-readout';
      const cells = [
        ['Mutated digits', function (el) { fillDigits(el, step); }],
        ['Weighted total', function (el) { el.textContent = String(step.total); }],
        ['Remainder', function (el) { el.textContent = step.total + ' mod ' + step.modulus + ' = ' + step.remainder; }],
        ['Gate verdict', function (el) { fillVerdict(el, step); }]
      ];
      cells.forEach(function (c) {
        const cell = document.createElement('div');
        cell.className = 'readout-cell';
        const lab = document.createElement('div');
        lab.className = 'readout-label';
        lab.textContent = c[0];
        const val = document.createElement('div');
        val.className = 'readout-val' + (c[0] === 'Mutated digits' ? ' is-digits' : '');
        c[1](val);
        cell.append(lab, val);
        grid.appendChild(cell);
      });

      const foot = document.createElement('figcaption');
      foot.className = 'readout-foot';
      const expl = document.createElement('span');
      expl.textContent = step.reason;
      const desc = document.createElement('span');
      desc.className = 'fig-caption';
      desc.textContent = step.description;
      foot.append(expl, desc);

      fig.append(title, blocks, grid, foot);
      blindStaticListEl.appendChild(fig);
    });
  }

  function buildBlindButtons(steps) {
    if (!blindStepBarEl) return;
    blindStepBarEl.innerHTML = '';
    if (blindTitlesEl) blindTitlesEl.innerHTML = '';

    steps.forEach(function (step, idx) {
      const btn = buildSwitchItem(step.title, idx, idx === 0);
      btn.classList.add('blind-step-btn');
      btn.addEventListener('click', function () {
        if (blindPin) blindPin.jumpTo(idx);
        else applyBlindStep(idx, 1);
      });
      blindStepBarEl.appendChild(btn);

      const parts = splitStepTitle(step.title);
      if (blindTitlesEl) blindTitlesEl.appendChild(buildTitleEl(parts.letter, parts.text));
    });
    wireTablistArrows(blindStepBarEl, '.switch-item');

    // runtime-bound copy in the intro
    document.querySelectorAll('[data-bind="blind-base"]').forEach(function (el) { el.textContent = steps[0].baseNumber; });
    document.querySelectorAll('[data-bind="blind-count"]').forEach(function (el) { el.textContent = String(steps.length); });

    buildBlindStatic(steps);
    if (!isPinMode() && blindStaticEl) {
      blindStaticEl.hidden = false;
      if (blindTrackEl) blindTrackEl.hidden = true;
    }

    blindPin = createPin(blindTrackEl, steps.length, function (idx, local) {
      applyBlindStep(idx, local);
    });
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
      setPanelTitles(blindTitlesEl, stepIdx);
      setPinCounter(blindSectionEl, stepIdx, blindSteps.length);
      setSwitchActive(blindStepBarEl, '.switch-item', stepIdx);
      if (audio) audio.ping(step.motion === 'swap' ? 'swap' : (step.valid ? 'slipped' : 'caught'));
    }
  }

  // --- Section 3: Measured catch rates (ring gauges + count-up) ---
  function initCounters(counters) {
    if (!countersSectionEl || !counters) return;
    $('spec-single').textContent = counters.singleDigitSpecimen;
    $('spec-gs1-adj').textContent = counters.gs1AdjacentSpecimen;
    $('spec-verhoeff-adj').textContent = counters.verhoeffAdjacentSpecimen;

    const targets = [
      { key: 'single', target: counters.singleDigitCatchRate },
      { key: 'gs1-adj', target: counters.gs1AdjacentCatchRate },
      { key: 'verhoeff-adj', target: counters.verhoeffAdjacentCatchRate }
    ].map(function (t) {
      const ring = $('bar-' + t.key);
      return Object.assign(t, {
        valEl: $('cnt-' + t.key),
        ringEl: ring,
        restEl: ring ? ring.parentNode.querySelector('.stat-ring-rest') : null,
        splitEl: document.querySelector('[data-split-for="' + t.key + '"]')
      });
    });

    // Caught / slipped split line: colour is paired with a shape cue and a word
    targets.forEach(function (t) {
      if (!t.splitEl) return;
      t.splitEl.innerHTML = '';
      const parts = [['cue-caught', 'Caught ' + t.target.toFixed(1) + '%']];
      const slippedShare = 100 - t.target;
      if (slippedShare > 0.05) parts.push(['cue-slipped', 'Slipped ' + slippedShare.toFixed(1) + '%']);
      parts.forEach(function (p) {
        const span = document.createElement('span');
        const cue = document.createElement('span');
        cue.className = p[0];
        cue.setAttribute('aria-hidden', 'true');
        span.append(cue, document.createTextNode(p[1]));
        t.splitEl.appendChild(span);
      });
    });

    function paint(t, value) {
      t.valEl.textContent = value.toFixed(1) + '%';
      if (t.ringEl) t.ringEl.style.strokeDasharray = value.toFixed(2) + ' 100';
    }

    function finish(t) {
      paint(t, t.target);
      const rest = 100 - t.target;
      if (t.restEl && rest > 0.05) {
        t.restEl.style.strokeDasharray = rest.toFixed(2) + ' 100';
        t.restEl.style.strokeDashoffset = (-t.target).toFixed(2);
        t.restEl.classList.add('is-shown');
      }
    }

    let animated = false;
    function showFinal() {
      animated = true;
      targets.forEach(finish);
    }

    function animateIn() {
      if (animated) return;
      animated = true;
      if (reducedMotion) return showFinal();

      const start = performance.now();
      const duration = 1400;
      function frame(now) {
        const u = Math.min(1, (now - start) / duration);
        const eased = u === 1 ? 1 : 1 - Math.pow(2, -10 * u);
        targets.forEach(function (t) { paint(t, t.target * eased); });
        if (u < 1) window.requestAnimationFrame(frame);
        else targets.forEach(finish);
      }
      window.requestAnimationFrame(frame);
    }

    const grid = $('counters-grid') || countersSectionEl;
    if (!reducedMotion && typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(function (entries) {
        if (entries[0] && entries[0].isIntersecting) {
          animateIn();
          io.disconnect();
        }
      }, { threshold: 0.3 });
      io.observe(grid);
    } else {
      showFinal();
    }
  }

  // --- Section 3b: Four schemes at a glance (flying cards) ---
  const glanceSectionEl = $('schemes-glance');
  const glanceCardsEl = $('glance-cards');
  let glanceCards = [];
  // start offsets as fractions of the viewport (x, y) + rotation in degrees
  const FLY_FROM = [
    [-0.34, 0.42, -9],
    [-0.12, 0.62, 6],
    [0.12, 0.5, -5],
    [0.32, 0.7, 8]
  ];

  function formatModulus(mod) {
    return typeof mod === 'number' ? 'mod ' + mod : String(mod) + ' group';
  }

  function initGlance(machineList) {
    if (!glanceCardsEl || !window.ValidatorSchemes) return;
    const byId = new Map((machineList || []).map((m) => [m.id, m]));
    glanceCardsEl.innerHTML = '';
    window.ValidatorSchemes.listSchemes().forEach(function (scheme, i) {
      const m = byId.get(scheme.id);
      const card = document.createElement('article');
      card.className = 'glance-card';
      card.setAttribute('role', 'listitem');

      const head = document.createElement('div');
      head.className = 'glance-card-head';
      const idx = document.createElement('span');
      idx.className = 'label';
      idx.textContent = String(i + 1).padStart(2, '0');
      const mod = document.createElement('span');
      mod.className = 'glance-mod';
      mod.textContent = m ? formatModulus(m.modulus) : scheme.allowedChars;
      head.append(idx, mod);

      const name = document.createElement('h3');
      name.className = 'glance-name';
      name.textContent = scheme.name;

      const used = document.createElement('p');
      used.className = 'glance-used';
      const usedLabel = document.createElement('span');
      usedLabel.className = 'label';
      usedLabel.textContent = 'Used for';
      used.append(usedLabel, document.createTextNode(scheme.usedFor));

      const rule = document.createElement('p');
      rule.className = 'glance-rule';
      rule.textContent = scheme.summary;

      card.append(head, name, used, rule);
      glanceCardsEl.appendChild(card);
    });
    glanceCards = Array.from(glanceCardsEl.children);
    updateGlance();
  }

  function updateGlance() {
    if (!glanceSectionEl || glanceCards.length === 0) return;
    if (reducedMotion) {
      glanceCards.forEach(function (c) { c.style.transform = ''; c.style.opacity = ''; });
      return;
    }
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const narrow = vw <= 768;
    const rect = glanceCardsEl.getBoundingClientRect();
    if (rect.bottom < -vh || rect.top > vh * 2) return;
    // 0 when the grid's top touches the viewport bottom, 1 when it reaches 35% from the top
    const base = (vh - rect.top) / (vh * 0.65);
    glanceCards.forEach(function (card, i) {
      const local = Math.max(0, Math.min(1, (base - i * 0.1) / 0.75));
      const e = 1 - Math.pow(1 - local, 3);
      const from = FLY_FROM[i % FLY_FROM.length];
      const k = 1 - e;
      const tx = narrow ? 0 : from[0] * vw * k;
      const ty = from[1] * vh * k * (narrow ? 0.4 : 1);
      const rot = from[2] * k;
      card.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) rotate(' + rot.toFixed(2) + 'deg)';
      card.style.opacity = (0.15 + 0.85 * e).toFixed(3);
    });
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

    const finished = machineStepIdx === m.steps.length - 1;
    pipeModEl.className = 'pipe-val' + (finished ? (m.valid ? ' is-caught' : ' is-slipped') : '');
    renderedMachineKey = activeMachineIdx + ':' + machineStepIdx;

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

  // --- Four schemes: pinned panels (one per scheme); scroll scrubs the trace ---
  const machineSectionEl = $('four-schemes');
  const machinePinTrackEl = $('machine-pin-track');
  const machineTitlesEl = $('machine-panel-titles');
  const machineStaticEl = $('machine-static');
  const machineStaticListEl = $('machine-static-list');
  let machinePin = null;
  let machineManual = false; // user took over with Play / Step / Back
  let renderedMachineKey = '';

  function selectMachine(idx, opts) {
    const m = machines[idx];
    if (!m) return;
    const changed = idx !== activeMachineIdx || renderedMachineKey === '';
    if (changed) {
      pauseMachine();
      machineManual = false;
      activeMachineIdx = idx;
      setSwitchActive(machineTabsEl, '.switch-item', idx);
      setPanelTitles(machineTitlesEl, idx);
      setPinCounter(machineSectionEl, idx, machines.length);
      if (machineStageCtrl && typeof machineStageCtrl.setMode === 'function') machineStageCtrl.setMode(m.id);
      if (audio) audio.ping('transition');
    }
    if (opts && typeof opts.step === 'number') {
      machineStepIdx = Math.max(0, Math.min(m.steps.length - 1, opts.step));
    } else if (changed) {
      machineStepIdx = 0;
    }
    if (changed || renderedMachineKey !== activeMachineIdx + ':' + machineStepIdx) renderMachineFrame();
  }

  function buildMachineStatic(list) {
    if (!machineStaticListEl) return;
    machineStaticListEl.innerHTML = '';
    list.forEach(function (m) {
      const fig = document.createElement('figure');
      fig.className = 'static-fig';
      const title = document.createElement('h3');
      title.className = 'static-fig-title';
      title.textContent = m.name;
      const track = document.createElement('div');
      track.className = 'machine-track';
      track.setAttribute('aria-hidden', 'true');
      m.steps.forEach(function (st) {
        const cell = document.createElement('div');
        cell.className = 'm-cell is-done';
        cell.textContent = st.char;
        track.appendChild(cell);
      });
      const cap = document.createElement('figcaption');
      cap.className = 'readout-foot';
      const left = document.createElement('span');
      const cue = document.createElement('span');
      cue.className = m.valid ? 'cue-caught' : 'cue-slipped';
      cue.setAttribute('aria-hidden', 'true');
      left.append(cue, document.createTextNode(' ' + (m.mode === 'table'
        ? 'Final dihedral state ' + m.total + (m.valid ? ' \u2192 valid' : ' \u2192 invalid')
        : m.total + ' mod ' + m.modulus + ' = ' + m.remainder + (m.valid ? ' \u2192 valid' : ' \u2192 invalid'))));
      const right = document.createElement('span');
      right.className = 'fig-caption';
      right.textContent = m.label + ' \u00b7 ' + m.variant;
      cap.append(left, right);
      fig.append(title, track, cap);
      machineStaticListEl.appendChild(fig);
    });
  }

  function initMachines(list) {
    machines = list;
    if (!machineTabsEl) return;
    machineTabsEl.innerHTML = '';
    if (machineTitlesEl) machineTitlesEl.innerHTML = '';

    machines.forEach(function (m, idx) {
      const btn = buildSwitchItem(m.name, idx, idx === 0);
      btn.classList.add('machine-tab');
      btn.addEventListener('click', function () {
        if (machinePin && isPinMode()) machinePin.jumpTo(idx);
        else selectMachine(idx, { step: 0 });
      });
      machineTabsEl.appendChild(btn);
      if (machineTitlesEl) machineTitlesEl.appendChild(buildTitleEl('', m.name));
    });

    wireTablistArrows(machineTabsEl, '.switch-item');

    const playBtn = $('machine-play');
    const pauseBtn = $('machine-pause');
    const prevBtn = $('machine-prev');
    const stepBtn = $('machine-step');
    if (playBtn) playBtn.addEventListener('click', function () { machineManual = true; playMachine(); });
    if (pauseBtn) pauseBtn.addEventListener('click', function () { machineManual = true; pauseMachine(); });
    if (prevBtn) prevBtn.addEventListener('click', function () {
      machineManual = true;
      pauseMachine();
      const m = machines[activeMachineIdx];
      if (!m) return;
      machineStepIdx = (machineStepIdx - 1 + m.steps.length) % m.steps.length;
      renderMachineFrame();
      if (audio) audio.ping('step');
    });
    if (stepBtn) stepBtn.addEventListener('click', function () {
      machineManual = true;
      pauseMachine();
      stepMachine();
    });

    document.querySelectorAll('.pill-speed').forEach(function (btn) {
      btn.addEventListener('click', function () {
        machineSpeed = Number(btn.dataset.speed) || 1;
        document.querySelectorAll('.pill-speed').forEach(function (b) {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        });
        if (machineTimer !== null) playMachine();
      });
    });

    buildMachineStatic(machines);
    if (!isPinMode()) {
      if (machineStaticEl) machineStaticEl.hidden = false;
      if (machinePinTrackEl) machinePinTrackEl.classList.add('is-static');
    }

    machinePin = createPin(machinePinTrackEl, machines.length, function (idx, local, fromJump) {
      const m = machines[idx];
      if (!m) return;
      if (fromJump) return selectMachine(idx, { step: 0 });
      if (idx !== activeMachineIdx) return selectMachine(idx, { step: Math.floor(local * (m.steps.length - 1)) });
      if (machineManual) return;
      selectMachine(idx, { step: Math.round(local * (m.steps.length - 1)) });
    });

    selectMachine(0, { step: 0 });
  }

  const methodSpecEl = $('method-specimen');
  const methodCountsEl = $('method-counts');
  const methodPayloadEl = $('method-payload');
  const methodCompareBodyEl = $('method-compare-body');

  function initMethod(report) {
    if (!report || !methodCountsEl || !methodCompareBodyEl) return;
    if (methodSpecEl) methodSpecEl.textContent = report.specimenLabel + ' · ' + report.totalMutations + ' total';
    if (methodPayloadEl) methodPayloadEl.textContent = 'Payload ' + report.payload;

    const total = Math.max(1, report.totalMutations);
    methodCountsEl.innerHTML = '';
    for (const c of report.classes) {
      const row = document.createElement('div');
      row.className = 'method-row';

      const name = document.createElement('span');
      name.className = 'method-row-name';
      name.textContent = c.shortLabel;

      const num = document.createElement('span');
      num.className = 'method-row-num';
      num.textContent = c.caught + '/' + c.tested + ' caught' + (c.slipped > 0 ? ' \u00b7 ' + c.slipped + ' slipped' : '');

      // bar length = this class's share of all mutations; split caught (cyan) / slipped (amber outline)
      const bar = document.createElement('div');
      bar.className = 'method-row-bar';
      bar.setAttribute('aria-hidden', 'true');
      const share = document.createElement('div');
      share.className = 'method-row-share';
      share.style.width = ((c.tested / total) * 100).toFixed(2) + '%';
      const caught = document.createElement('div');
      caught.className = 'method-row-caught';
      caught.style.width = c.tested > 0 ? ((c.caught / c.tested) * 100).toFixed(2) + '%' : '0%';
      const slipped = document.createElement('div');
      slipped.className = 'method-row-slipped';
      slipped.style.width = c.tested > 0 ? ((c.slipped / c.tested) * 100).toFixed(2) + '%' : '0%';
      share.append(caught, slipped);
      bar.appendChild(share);

      row.append(name, num, bar);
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
      if (heroModeEl) heroModeEl.textContent = reducedMotion ? 'WebGL · static' : 'WebGL';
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
    setPageInert(true);
    if (!window.ValidatorSchemes || !window.ValidatorSimulator || !window.LabSpecimens) {
      setProgress(0, 'Engine modules missing.');
      return;
    }

    let lattice = null;
    let counters = null;
    let machineData = null;
    let methodReport = null;

    // Each task is real work; progress = completed / total.
    const tasks = [
      { status: 'Loading typography\u2026', run: function () { return document.fonts && document.fonts.ready; } },
      { status: 'Sampling number-space lattice\u2026', run: function () { lattice = window.LabSpecimens.sampleNumberSpaceLattice(12, 10, 12); } },
      { status: 'Searching blind-spot mutations\u2026', run: function () { blindSteps = window.LabSpecimens.buildBlindSpotSteps().slice(0, 4); } },
      { status: 'Computing catch rates\u2026', run: function () { counters = window.LabSpecimens.computeRuntimeCounters(); } },
      { status: 'Tracing scheme machines\u2026', run: function () { machineData = window.LabSpecimens.buildSchemeMachines(); } },
      { status: 'Enumerating exhaustive mutations\u2026', run: function () { methodReport = window.LabSpecimens.buildMethodReport('482910537'); } },
      {
        status: 'Building scenes\u2026',
        run: function () {
          if (motion) motion.prepareReveals(document);
          describeHero(lattice);
          buildBlindButtons(blindSteps);
          initVisualStages(lattice, blindSteps);
          applyBlindStep(0, 1);
          initCounters(counters);
          initGlance(machineData);
          initMachines(machineData);
          initMethod(methodReport);
          if (motion) motion.observeReveals(document);
          updateScroll();
        }
      }
    ];

    for (let i = 0; i < tasks.length; i++) {
      setProgress((i / tasks.length) * 100, tasks[i].status);
      await nextFrame();
      await tasks[i].run();
    }
    setProgress(100, 'Calibration complete.');
    if (!reducedMotion) await new Promise((r) => window.setTimeout(r, 260));
    showEnterChoice();
  }

  function describeHero(lattice) {
    if (!heroStageDescEl || !lattice) return;
    const valid = lattice.filter((p) => p.valid).length;
    heroStageDescEl.textContent =
      'Lattice of ' + lattice.length + ' sampled 13-digit numbers that share one prefix. ' +
      valid + ' of them (' + ((valid / lattice.length) * 100).toFixed(1) + '%) carry a valid GS1 check digit and are drawn in cyan; the rest are dim.';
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

  // --- CTA: horizontal track (label + one huge line slide across) ---
  const ctaTrackEl = $('cta-track');
  const ctaLineEl = $('cta-heading');
  const ctaLabelEl = $('cta-label');

  function updateCta() {
    if (!ctaTrackEl || !ctaLineEl) return;
    if (reducedMotion) return;
    const rect = ctaTrackEl.getBoundingClientRect();
    const vh = window.innerHeight;
    if (rect.bottom < 0 || rect.top > vh) return;
    // progress from when the track enters (top = vh) to when its sticky releases
    const travel = Math.max(1, ctaTrackEl.offsetHeight - vh);
    const p = Math.max(0, Math.min(1, (vh - rect.top) / (vh + travel)));
    const vw = window.innerWidth;
    const lineW = ctaLineEl.scrollWidth;
    const startX = vw * 0.35;
    const endX = Math.min(0, vw - lineW);
    const x = startX + (endX - startX) * p;
    ctaLineEl.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
    // the label slides in from the right and settles at its column (slower than the line)
    if (ctaLabelEl) ctaLabelEl.style.transform = 'translate3d(' + (startX * 0.6 * Math.max(0, 1 - p * 1.6)).toFixed(1) + 'px,0,0)';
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
    updateGlance();

    if (blindPin) blindPin.update();
    if (machinePin) machinePin.update();
    updateCta();
  }

  window.addEventListener('resize', function () {
    if (!scrollQueued) {
      scrollQueued = true;
      window.requestAnimationFrame(updateScroll);
    }
  });

  window.addEventListener('scroll', function () {
    if (!scrollQueued) {
      scrollQueued = true;
      window.requestAnimationFrame(updateScroll);
    }
  }, { passive: true });

  if (audioToggleEl) {
    audioToggleEl.addEventListener('click', function () {
      setAudio(audioToggleEl.getAttribute('aria-pressed') !== 'true');
    });
  }

  if (motion) motion.init();
  updateScroll();
  runCalibration();
})();
