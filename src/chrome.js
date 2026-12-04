/**
 * Shared fixed-chrome behaviour for index.html and lab.html:
 * collapses the top-right anchors into a menu button at <=768px.
 */
(function () {
  'use strict';

  const nav = document.querySelector('.top-nav');
  const btn = document.getElementById('nav-menu-btn');
  const links = document.getElementById('nav-links');
  if (!nav || !btn || !links) return;

  function setOpen(open) {
    nav.classList.toggle('menu-open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.textContent = open ? 'Close' : 'Menu';
  }

  btn.addEventListener('click', function () {
    setOpen(btn.getAttribute('aria-expanded') !== 'true');
  });

  links.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      btn.focus();
    }
  });
})();
