/**
 * Lightweight 2D Canvas fallback when WebGL is unavailable or on mobile/low-power mode.
 * Displays the exact same real sampled number-space lattice, 5 blind-spot steps,
 * and ambient particle fields for mobile / no-WebGL devices.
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
        const h = Math.max(220, container.clientHeight);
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
          const y = pad + p.y * cellH + Math.sin(p.x * 0.6) * 4;
          ctx.fillStyle = p.valid ? '#38bdf8' : 'rgba(142, 170, 180, 0.28)';
          ctx.beginPath();
          ctx.arc(x, y, p.valid ? 3.5 : 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      draw();
      window.addEventListener('resize', draw);
      return { renderOnce: draw, setScrollMorph: function () {} };
    }

    function mountBlindSpots(container, steps) {
      const wrap = document.createElement('div');
      wrap.className = 'fallback-blocks';
      container.innerHTML = '';
      container.appendChild(wrap);

      function setStepState(stepIndex, progress) {
        const step = steps[stepIndex];
        if (!step) return;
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

    function mountAmbientField(container, mode) {
      const canvas = document.createElement('canvas');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(canvas);

      let activeMode = mode || 'wave';
      let highlight = -1;
      let pulseState = null;

      function draw() {
        const w = Math.max(200, container.clientWidth);
        const h = Math.max(120, container.clientHeight);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#04141a';
        ctx.fillRect(0, 0, w, h);

        const count = 96;
        for (let i = 0; i < count; i++) {
          const u = i / (count - 1);
          const x = 16 + u * (w - 32);
          const y = h * 0.5 + Math.sin(u * Math.PI * (activeMode === 'ring' ? 4 : 2.5)) * (h * 0.28);
          const isHit = highlight >= 0 && (i % 16 === highlight % 16);
          ctx.fillStyle = isHit
            ? (pulseState === 'slipped' ? '#f59e0b' : '#38bdf8')
            : (i % 10 === 0 ? 'rgba(56, 189, 248, 0.5)' : 'rgba(142, 170, 180, 0.25)');
          ctx.beginPath();
          ctx.arc(x, y, isHit ? 3.2 : 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      draw();
      window.addEventListener('resize', draw);
      return {
        setMode(next) { activeMode = next; draw(); },
        setHighlight(idx, state) { highlight = idx; pulseState = state; draw(); }
      };
    }

    return { mountHero, mountBlindSpots, mountAmbientField };
  }

  root.LabFallback2D = { createFallback2D };
})(window);
