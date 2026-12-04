/**
 * lab.html: small ring gauges on the "Caught" and "Went unnoticed" KPI tiles.
 * app.js stays untouched: this observes #sim-kpis and decorates the tiles app.js
 * renders, reading the counts it computed (tested / caught / unnoticed).
 */
(function () {
  'use strict';

  const kpis = document.getElementById('sim-kpis');
  if (!kpis || typeof MutationObserver === 'undefined') return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SIZE = 44;
  const R = 21;

  function firstInt(text) {
    const m = /-?\d+/.exec(String(text || '').replace(/[\s,]/g, ''));
    return m ? Number(m[0]) : NaN;
  }

  function tileByLabel(tiles, re, fallbackIdx) {
    return tiles.find((t) => re.test(t.textContent)) || tiles[fallbackIdx] || null;
  }

  function ring(share, kind, label) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'kpi-ring');
    svg.setAttribute('viewBox', '0 0 ' + SIZE + ' ' + SIZE);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('class', 'kpi-ring-track');
    const arc = document.createElementNS(SVG_NS, 'circle');
    arc.setAttribute('class', 'kpi-ring-arc ' + kind);
    arc.setAttribute('pathLength', '100');
    [track, arc].forEach(function (c) {
      c.setAttribute('cx', String(SIZE / 2));
      c.setAttribute('cy', String(SIZE / 2));
      c.setAttribute('r', String(R));
    });
    const pct = Math.max(0, Math.min(100, share * 100));
    arc.setAttribute('stroke-dasharray', pct.toFixed(2) + ' 100');
    svg.append(track, arc);
    return svg;
  }

  function decorate() {
    const tiles = Array.from(kpis.children).filter((n) => n.classList && n.classList.contains('kpi'));
    if (tiles.length < 4) return;
    const testedTile = tileByLabel(tiles, /tested/i, 1);
    const caughtTile = tileByLabel(tiles, /caught/i, 2);
    const slippedTile = tileByLabel(tiles, /unnoticed/i, 3);
    const tested = firstInt(testedTile && testedTile.querySelector('.kpi-val') && testedTile.querySelector('.kpi-val').textContent);
    const caught = firstInt(caughtTile && caughtTile.querySelector('.kpi-val') && caughtTile.querySelector('.kpi-val').textContent);
    const slipped = firstInt(slippedTile && slippedTile.querySelector('.kpi-val') && slippedTile.querySelector('.kpi-val').textContent);
    if (!(tested > 0) || isNaN(caught) || isNaN(slipped)) return;

    [[caughtTile, caught, 'is-caught', 'Caught'], [slippedTile, slipped, 'is-slipped', 'Went unnoticed']].forEach(function (cfg) {
      const tile = cfg[0];
      if (!tile || tile.querySelector('.kpi-ring')) return;
      const share = cfg[1] / tested;
      tile.appendChild(ring(share, cfg[2], cfg[3] + ': ' + cfg[1] + ' of ' + tested + ' (' + (share * 100).toFixed(1) + '%)'));
    });
  }

  new MutationObserver(decorate).observe(kpis, { childList: true });
  decorate();
})();
