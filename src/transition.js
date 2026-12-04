/**
 * Cross-page transition helper using View Transitions API when available,
 * falling back to a short opacity fade.
 */
(function () {
  'use strict';

  function shouldIntercept(link, event) {
    if (!link || event.defaultPrevented || event.button !== 0) return false;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    if (link.target && link.target !== '_self') return false;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('http')) return false;
    return true;
  }

  document.addEventListener('click', function (event) {
    const link = event.target && event.target.closest ? event.target.closest('a[data-transition]') : null;
    if (!shouldIntercept(link, event)) return;

    const href = link.getAttribute('href');
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    event.preventDefault();

    if (typeof document.startViewTransition === 'function') {
      document.startViewTransition(function () {
        window.location.href = href;
      });
      return;
    }

    document.body.classList.add('is-leaving');
    window.setTimeout(function () {
      window.location.href = href;
    }, 180);
  });
})();
