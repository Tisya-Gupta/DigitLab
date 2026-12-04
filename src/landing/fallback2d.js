/**
 * Lightweight 2D Canvas fallback when WebGL is unavailable or on mobile/low-power mode.
 * Displays the exact same real sampled number-space lattice and 13-digit blind-spot steps.
 */
(function (root) {
  'use strict';

  function createFallback2D() {
    function mountHero(container, latticeData) {
      const canvas = document.createElement('canvas');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(canvas);

      const points = latticeData || root.LabSpecimens.sampleNumberSpaceLattice(12, 10, 4);

      function draw() {
        const w = Math.max(240, container.clientWidth);
        const h = Math.max(240, container.clientHeight);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#04141a';
        ctx.fillRect(0, 0, w, h);

        const pad = 28;
        const cols = 12;
        const rows = 10;
        const cellW = (w - pad * 2) / (cols - 1);
        const cellH = (h - pad * 2) / (rows - 1);

        for (let i = 0; i < Math.min(points.length, cols * rows); i++) {
          const p = points[i];
          const x = pad + p.x * cellW;
          const y = pad + p.y * cellH;
          ctx.fillStyle = p.valid ? '#38bdf8' : 'rgba(142, 170, 180, 0.28)';
          ctx.beginPath();
          ctx.arc(x, y, p.valid ? 3.5 : 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      draw();
      window.addEventListener('resize', draw);
      return { renderOnce: draw };
    }

    function mountBlindSpots(container, steps) {
      const wrap = document.createElement('div');
      wrap.className = 'fallback-blocks';
      container.innerHTML = '';
      container.appendChild(wrap);

      function setStepState(stepIndex, progress) {
        const step = steps[stepIndex];
        const settled = progress >= 0.5;
        const shown = settled ? step.mutated : step.baseNumber;
        const hits = new Set(step.positions);
        const cls = step.valid ? 'is-slipped' : 'is-caught';

        wrap.innerHTML = '';
        for (let i = 0; i < shown.length; i++) {
          const cell = document.createElement('div');
          cell.className = 'fb-block' + (settled && hits.has(i) ? ' ' + cls : '');
          cell.textContent = shown[i];
          wrap.appendChild(cell);
        }
        const gate = document.createElement('div');
        gate.className = 'fb-gate ' + (step.valid ? 'is-slipped' : 'is-caught');
        gate.textContent = step.valid ? '□ Slipped' : '■ Caught';
        wrap.appendChild(gate);
      }

      setStepState(0, 1);
      return { setStepState };
    }

    return { mountHero, mountBlindSpots };
  }

  root.LabFallback2D = { createFallback2D };
})(window);
