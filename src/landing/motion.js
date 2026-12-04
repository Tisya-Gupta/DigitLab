/**
 * Motion primitives for the landing page (vanilla, no dependencies):
 *  - Smooth wheel scrolling (lerp 0.1) layered on native scroll so `position: sticky`
 *    pins, anchors, keyboard and IntersectionObserver keep working. Desktop (>1024px)
 *    and motion-OK only.
 *  - SplitText-style reveals: [data-reveal="words"|"lines"] get per-word masks and a
 *    60ms stagger per word / per line; [data-fade] elements fade-rise.
 */
(function (root) {
  'use strict';

  const doc = document.documentElement;
  const mqReduced = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reducedMotion = Boolean(mqReduced && mqReduced.matches);
  const STAGGER_MS = 60;

  doc.classList.add('js-motion');

  // ---------------------------------------------------------------- reveals
  function splitWords(el) {
    if (!el || el.dataset.split === 'done') return [];
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', text);
    el.textContent = '';
    const inners = [];
    text.split(' ').forEach(function (word, i, arr) {
      const mask = document.createElement('span');
      mask.className = 'rv-mask';
      mask.setAttribute('aria-hidden', 'true');
      const inner = document.createElement('span');
      inner.className = 'rv-inner';
      inner.textContent = word;
      mask.appendChild(inner);
      el.appendChild(mask);
      if (i < arr.length - 1) el.appendChild(document.createTextNode(' '));
      inners.push(inner);
    });
    el.dataset.split = 'done';
    return inners;
  }

  function assignDelays(el) {
    const inners = Array.from(el.querySelectorAll('.rv-inner'));
    const mode = el.getAttribute('data-reveal');
    const base = Number(el.getAttribute('data-reveal-delay') || 0);
    if (mode === 'lines') {
      // group words by rendered line (offsetTop of the mask)
      let line = -1;
      let lastTop = null;
      inners.forEach(function (inner) {
        const top = inner.parentNode.offsetTop;
        if (lastTop === null || Math.abs(top - lastTop) > 4) {
          line += 1;
          lastTop = top;
        }
        inner.style.setProperty('--rv-delay', (base + line * STAGGER_MS) + 'ms');
      });
    } else {
      inners.forEach(function (inner, i) {
        inner.style.setProperty('--rv-delay', (base + i * STAGGER_MS) + 'ms');
      });
    }
    return inners.length;
  }

  function prepareReveals(scope) {
    const els = Array.from((scope || document).querySelectorAll('[data-reveal]'));
    els.forEach(function (el) {
      splitWords(el);
      assignDelays(el);
    });
    Array.from((scope || document).querySelectorAll('[data-fade]')).forEach(function (el) {
      const d = el.getAttribute('data-fade-delay');
      if (d) el.style.setProperty('--fade-delay', d + 'ms');
    });
    return els;
  }

  function reveal(el) {
    if (el) el.classList.add('is-in');
  }

  function observeReveals(scope) {
    const targets = Array.from((scope || document).querySelectorAll('[data-reveal], [data-fade]'))
      .filter(function (el) { return !el.hasAttribute('data-reveal-manual') && !el.closest('[data-reveal-manual]'); });

    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      targets.forEach(reveal);
      return;
    }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          reveal(entry.target);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
    targets.forEach(function (el) { io.observe(el); });
  }

  // ---------------------------------------------------------------- smooth scroll
  const LERP = 0.1;
  let smoothOn = false;
  let target = 0;
  let current = 0;
  let rafId = null;
  let lastWritten = -1;

  function maxScroll() {
    return Math.max(0, doc.scrollHeight - root.innerHeight);
  }

  function frame() {
    current += (target - current) * LERP;
    if (Math.abs(target - current) < 0.5) current = target;
    lastWritten = Math.round(current);
    root.scrollTo(0, current);
    if (current !== target) {
      rafId = root.requestAnimationFrame(frame);
    } else {
      rafId = null;
    }
  }

  function start() {
    if (rafId === null) rafId = root.requestAnimationFrame(frame);
  }

  function stop() {
    if (rafId !== null) root.cancelAnimationFrame(rafId);
    rafId = null;
    current = target = root.scrollY;
  }

  function hasScrollableAncestor(node, deltaY) {
    while (node && node !== document.body && node !== doc) {
      if (node.nodeType === 1) {
        const style = root.getComputedStyle(node);
        const oy = style.overflowY;
        if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 1) {
          if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
          if (deltaY < 0 && node.scrollTop > 0) return true;
        }
      }
      node = node.parentNode;
    }
    return false;
  }

  function onWheel(e) {
    if (!smoothOn || e.ctrlKey || document.body.classList.contains('is-locked')) return;
    if (hasScrollableAncestor(e.target, e.deltaY)) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? root.innerHeight : 1;
    if (rafId === null) current = target = root.scrollY;
    target = Math.max(0, Math.min(maxScroll(), target + e.deltaY * unit));
    start();
  }

  function onNativeScroll() {
    // keyboard, scrollbar drag, find-in-page, focus scrolling: resync
    if (rafId === null && Math.abs(root.scrollY - lastWritten) > 1) {
      current = target = root.scrollY;
    }
  }

  function wantsSmooth() {
    return !reducedMotion && root.innerWidth > 1024 && !('ontouchstart' in root && root.innerWidth <= 1024);
  }

  function enableSmooth() {
    smoothOn = wantsSmooth();
    doc.classList.toggle('has-smooth', smoothOn);
    if (!smoothOn) stop();
    return smoothOn;
  }

  function scrollToY(y, opts) {
    const clamped = Math.max(0, Math.min(maxScroll(), y));
    if (smoothOn && !(opts && opts.instant)) {
      if (rafId === null) current = root.scrollY;
      target = clamped;
      start();
    } else {
      root.scrollTo({ top: clamped, behavior: reducedMotion || (opts && opts.instant) ? 'auto' : 'smooth' });
    }
  }

  function scrollToEl(el, opts) {
    if (!el) return;
    const y = el.getBoundingClientRect().top + root.scrollY;
    scrollToY(y, opts);
  }

  function init() {
    enableSmooth();
    root.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('scroll', onNativeScroll, { passive: true });
    root.addEventListener('keydown', function (e) {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) stop();
    });
    root.addEventListener('pointerdown', function (e) {
      // scrollbar drag (pointer on the root element outside the body box)
      if (e.target === doc) stop();
    });
    let resizeTimer = null;
    root.addEventListener('resize', function () {
      root.clearTimeout(resizeTimer);
      resizeTimer = root.setTimeout(enableSmooth, 150);
    });

    // in-page anchors go through the same scroller and move focus for keyboard users
    document.addEventListener('click', function (e) {
      const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const id = a.getAttribute('href').slice(1);
      const dest = id ? document.getElementById(id) : document.body;
      if (!dest) return;
      e.preventDefault();
      scrollToEl(dest);
      if (history && history.replaceState) history.replaceState(null, '', '#' + id);
      if (!dest.hasAttribute('tabindex')) dest.setAttribute('tabindex', '-1');
      dest.focus({ preventScroll: true });
    });
  }

  root.LabMotion = {
    reducedMotion: reducedMotion,
    init: init,
    isSmooth: function () { return smoothOn; },
    prepareReveals: prepareReveals,
    observeReveals: observeReveals,
    reveal: reveal,
    splitWords: splitWords,
    scrollToY: scrollToY,
    scrollToEl: scrollToEl,
    STAGGER_MS: STAGGER_MS
  };
})(window);
