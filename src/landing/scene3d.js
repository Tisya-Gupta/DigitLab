/**
 * Shared single-WebGLRenderer Three.js controller for:
 *   1. Hero 3D number-space point lattice (with mouse parallax + depth fog).
 *   2. Blind Spots 13-digit block array (flip, arc swap, dual change, verification gate).
 *
 * Uses one offscreen WebGLRenderer blitted to visible 2D canvases and pauses
 * off-screen scenes via IntersectionObserver to stay at 60fps with minimal GPU load.
 */
(function (root) {
  'use strict';

  function makeDigitTexture(digit, state) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 160;
    const ctx = c.getContext('2d');

    const bg = state === 'caught' ? '#0c2c3b' : state === 'slipped' ? '#2c1e08' : '#081b22';
    const stroke = state === 'caught' ? '#38bdf8' : state === 'slipped' ? '#f59e0b' : '#355663';
    const text = state === 'caught' ? '#38bdf8' : state === 'slipped' ? '#f59e0b' : '#e6f1f4';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, c.width - 8, c.height - 8);

    ctx.fillStyle = text;
    ctx.font = '600 84px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(digit), c.width / 2, c.height / 2 + 4);

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createShared3D(options) {
    const THREE = root.THREE;
    if (!THREE) return null;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch (_) {
      return null;
    }

    const maxDpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(maxDpr);
    renderer.setClearColor(0x04141a, 1);

    const scenes = new Map();
    let rafId = null;

    function registerScene(name, container, setupFn) {
      const displayCanvas = document.createElement('canvas');
      displayCanvas.className = 'gl-blit-canvas';
      displayCanvas.style.width = '100%';
      displayCanvas.style.height = '100%';
      displayCanvas.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(displayCanvas);

      const entry = setupFn(THREE, displayCanvas, container);
      entry.visible = false;
      entry.container = container;
      entry.displayCanvas = displayCanvas;
      entry.ctx2d = displayCanvas.getContext('2d');
      scenes.set(name, entry);

      if (typeof IntersectionObserver !== 'undefined') {
        const io = new IntersectionObserver(function (entries) {
          entry.visible = Boolean(entries[0] && entries[0].isIntersecting);
          if (entry.visible) ensureLoop();
        }, { threshold: 0.02 });
        io.observe(container);
      } else {
        entry.visible = true;
      }

      return entry;
    }

    function blitScene(entry, timeSec) {
      const w = Math.max(200, entry.container.clientWidth);
      const h = Math.max(200, entry.container.clientHeight);
      const targetW = Math.round(w * maxDpr);
      const targetH = Math.round(h * maxDpr);

      if (entry.displayCanvas.width !== targetW || entry.displayCanvas.height !== targetH) {
        entry.displayCanvas.width = targetW;
        entry.displayCanvas.height = targetH;
      }

      renderer.setSize(w, h, false);
      if (entry.camera.aspect !== w / h) {
        entry.camera.aspect = w / h;
        entry.camera.updateProjectionMatrix();
      }

      entry.update(timeSec);
      renderer.render(entry.scene, entry.camera);
      entry.ctx2d.drawImage(renderer.domElement, 0, 0, targetW, targetH);
    }

    function tick(nowMs) {
      let anyVisible = false;
      const t = nowMs * 0.001;
      for (const entry of scenes.values()) {
        if (!entry.visible) continue;
        anyVisible = true;
        blitScene(entry, t);
      }
      if (anyVisible && !options.reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    }

    function ensureLoop() {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function renderOnce() {
      const t = performance.now() * 0.001;
      for (const entry of scenes.values()) {
        if (entry.visible) blitScene(entry, t);
      }
    }

    // --- Scene 1: Hero 3D Point Lattice ---
    function initHero(container, latticeData) {
      return registerScene('hero', container, function (THREE) {
        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(0x04141a, 0.042);

        const camera = new THREE.PerspectiveCamera(42, 1.4, 0.1, 100);
        camera.position.set(0, 1.4, 15.5);

        const nx = 12, ny = 10, nz = 12;
        const points = latticeData || root.LabSpecimens.sampleNumberSpaceLattice(nx, ny, nz);
        const positions = new Float32Array(points.length * 3);
        const colors = new Float32Array(points.length * 3);

        const cyan = new THREE.Color(0x38bdf8);
        const dim = new THREE.Color(0x274754);

        for (let i = 0; i < points.length; i++) {
          const p = points[i];
          positions[i * 3] = (p.x - (nx - 1) / 2) * 1.15;
          positions[i * 3 + 1] = (p.y - (ny - 1) / 2) * 1.05;
          positions[i * 3 + 2] = (p.z - (nz - 1) / 2) * 1.15;

          const col = p.valid ? cyan : dim;
          colors[i * 3] = col.r;
          colors[i * 3 + 1] = col.g;
          colors[i * 3 + 2] = col.b;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        const mat = new THREE.PointsMaterial({
          size: 0.17,
          vertexColors: true,
          transparent: true,
          opacity: 0.92
        });

        const cloud = new THREE.Points(geo, mat);
        scene.add(cloud);

        // Subtle bounding frame hairlines + coordinate axis ticks
        const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(13.2, 9.8, 13.2));
        const boxLine = new THREE.LineSegments(boxGeo, new THREE.LineBasicMaterial({ color: 0x173844 }));
        scene.add(boxLine);

        const tickPts = [];
        for (let t = -6; t <= 6; t += 2) {
          tickPts.push(new THREE.Vector3(t, -4.9, 6.6), new THREE.Vector3(t, -5.25, 6.6));
          tickPts.push(new THREE.Vector3(-6.6, -4.9, t), new THREE.Vector3(-6.95, -4.9, t));
        }
        const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
        const tickLine = new THREE.LineSegments(tickGeo, new THREE.LineBasicMaterial({ color: 0x587480 }));
        scene.add(tickLine);

        const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
        container.addEventListener('pointermove', function (e) {
          const r = container.getBoundingClientRect();
          pointer.tx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
          pointer.ty = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
        });
        container.addEventListener('pointerleave', function () {
          pointer.tx = 0;
          pointer.ty = 0;
        });

        return {
          scene,
          camera,
          update(t) {
            pointer.x += (pointer.tx - pointer.x) * 0.06;
            pointer.y += (pointer.ty - pointer.y) * 0.06;
            const drift = options.reducedMotion ? 0.35 : t * 0.04;
            cloud.rotation.y = drift + pointer.x * 0.05;
            cloud.rotation.x = 0.18 + pointer.y * 0.04;
            boxLine.rotation.y = cloud.rotation.y;
            boxLine.rotation.x = cloud.rotation.x;
            tickLine.rotation.y = cloud.rotation.y;
            tickLine.rotation.x = cloud.rotation.x;
          }
        };
      });
    }

    // --- Scene 2: Blind Spots 13 Digit Blocks + Gate ---
    function initBlindSpots(container, steps) {
      return registerScene('blindSpots', container, function (THREE) {
        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(0x04141a, 0.028);

        const camera = new THREE.PerspectiveCamera(36, 1.8, 0.1, 100);
        camera.position.set(0, 1.15, 16.2);
        camera.lookAt(0, 0, 0);

        scene.add(new THREE.AmbientLight(0xd7edf2, 0.9));
        const dirLight = new THREE.DirectionalLight(0xffffff, 0.65);
        dirLight.position.set(3, 6, 8);
        scene.add(dirLight);

        const base = steps[0].baseNumber;
        const count = base.length; // 13
        const spacing = 1.12;
        const startX = -((count - 1) * spacing) / 2 - 0.4;

        // Cache textures per "digit:state" to avoid per-frame allocations
        const texCache = new Map();
        function getTex(d, state) {
          const k = d + ':' + state;
          if (!texCache.has(k)) texCache.set(k, makeDigitTexture(d, state));
          return texCache.get(k);
        }

        const blockGeo = new THREE.BoxGeometry(0.92, 1.24, 0.42);
        const sideMat = new THREE.MeshStandardMaterial({ color: 0x09222b, roughness: 0.75 });
        const blocks = [];

        for (let i = 0; i < count; i++) {
          const faceMat = new THREE.MeshBasicMaterial({ map: getTex(base[i], 'base') });
          const mesh = new THREE.Mesh(blockGeo, [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat]);
          mesh.position.set(startX + i * spacing, 0, 0);
          scene.add(mesh);
          blocks.push({ mesh, faceMat, homeX: startX + i * spacing, digit: base[i], state: 'base' });
        }

        // Baseline axis hairline under the blocks
        const axisGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(startX - 0.7, -0.95, 0),
          new THREE.Vector3(startX + count * spacing + 0.6, -0.95, 0)
        ]);
        scene.add(new THREE.Line(axisGeo, new THREE.LineBasicMaterial({ color: 0x1d4350 })));

        // Verification gate frame at the right end
        const gateX = startX + count * spacing + 0.35;
        const gateEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.32, 1.85, 1.15));
        const gateMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
        const gateWire = new THREE.LineSegments(gateEdges, gateMat);
        gateWire.position.set(gateX, 0, 0);
        scene.add(gateWire);

        const gatePlane = new THREE.Mesh(
          new THREE.PlaneGeometry(0.24, 1.75),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
        );
        gatePlane.rotation.y = Math.PI / 2;
        gatePlane.position.set(gateX, 0, 0);
        scene.add(gatePlane);

        const animState = { stepIndex: 0, progress: 1 };

        function setStepState(stepIndex, progress) {
          animState.stepIndex = stepIndex;
          animState.progress = Math.max(0, Math.min(1, progress));
          if (options.reducedMotion) animState.progress = 1;
        }

        function easeInOut(u) {
          return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        }

        return {
          scene,
          camera,
          setStepState,
          update() {
            const step = steps[animState.stepIndex];
            const p = easeInOut(animState.progress);
            const hitSet = new Set(step.positions);
            const hitState = step.valid ? 'slipped' : 'caught';

            for (let i = 0; i < count; i++) {
              const b = blocks[i];
              let x = b.homeX;
              let y = 0;
              let z = 0;
              let rotX = 0;
              let rotY = 0;
              let displayDigit = step.baseNumber[i];
              let visualState = 'base';

              if (hitSet.has(i)) {
                if (step.motion === 'swap' && step.positions.length === 2) {
                  const a = step.positions[0];
                  const c = step.positions[1];
                  const other = i === a ? c : a;
                  const targetX = blocks[other].homeX;
                  x = b.homeX + (targetX - b.homeX) * p;
                  const arc = Math.sin(p * Math.PI);
                  y = arc * (i === a ? 0.95 : -0.75);
                  z = arc * (i === a ? 1.15 : -0.65);
                  if (p > 0.25) visualState = hitState;
                } else {
                  rotX = p * Math.PI * 2;
                  y = Math.sin(p * Math.PI) * 0.45;
                  if (p >= 0.5) {
                    displayDigit = step.mutated[i];
                    visualState = hitState;
                  }
                }
              }

              b.mesh.position.set(x, y, z);
              b.mesh.rotation.set(rotX, rotY, 0);

              if (b.digit !== displayDigit || b.state !== visualState) {
                b.digit = displayDigit;
                b.state = visualState;
                b.faceMat.map = getTex(displayDigit, visualState);
                b.faceMat.needsUpdate = true;
              }
            }

            // Gate color lights cyan (caught) or amber (slipped) after motion settles
            const gateColor = step.valid ? 0xf59e0b : 0x38bdf8;
            const activeGate = p > 0.65 ? 1 : 0.35;
            gateMat.color.setHex(gateColor);
            gatePlane.material.color.setHex(gateColor);
            gatePlane.material.opacity = 0.08 + activeGate * 0.22;
          }
        };
      });
    }

    function dispose() {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = null;
      for (const entry of scenes.values()) {
        entry.scene.traverse(function (obj) {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => m.dispose());
          }
        });
      }
      renderer.dispose();
    }

    window.addEventListener('pagehide', dispose);

    return {
      initHero,
      initBlindSpots,
      renderOnce,
      ensureLoop,
      dispose
    };
  }

  root.LabScene3D = { createShared3D };
})(window);
