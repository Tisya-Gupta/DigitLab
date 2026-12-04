/**
 * Shared single-WebGLRenderer Three.js engine for Check-Digit Lab:
 *   1. Hero: Custom ShaderMaterial multi-topology particle universe (~3,600 points)
 *      morphing between sphere, curved sheet, expanding wave, coordinate lattice,
 *      separated numerical streams, and reassembled matrix + 3D digit markers.
 *   2. Blind Spots: 13 3D digit blocks, curved swap trajectory arcs, reactive
 *      surrounding particle ribbon, dual highlight rings, and verification gate.
 *   3. Ambient Data-Driven Stages: Counters, Four-Scheme Machine, CTA convergence,
 *      and Lab interactive trace/simulation particle stage.
 *
 * Uses one offscreen WebGLRenderer blitted to visible 2D canvases and pauses
 * off-screen scenes via IntersectionObserver to stay smooth with minimal GPU load.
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
    ctx.font = '600 84px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(digit), c.width / 2, c.height / 2 + 4);

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function makeParticleShaderMaterial(THREE, pixelRatio) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWaveAmp: { value: 0.35 },
        uPointSize: { value: 3.4 * pixelRatio },
        uOpacity: { value: 0.92 }
      },
      vertexShader: [
        'attribute float aSize;',
        'attribute vec3 aColor;',
        'varying vec3 vColor;',
        'varying float vDepth;',
        'uniform float uTime;',
        'uniform float uWaveAmp;',
        'uniform float uPointSize;',
        'void main() {',
        '  vColor = aColor;',
        '  vec3 pos = position;',
        '  pos.y += sin(pos.x * 0.45 + uTime * 0.9) * cos(pos.z * 0.45 + uTime * 0.7) * uWaveAmp;',
        '  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);',
        '  vDepth = clamp((-mvPosition.z - 6.0) / 22.0, 0.0, 1.0);',
        '  gl_PointSize = clamp(uPointSize * aSize * (16.0 / max(4.0, -mvPosition.z)), 1.5, 14.0);',
        '  gl_Position = projectionMatrix * mvPosition;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor;',
        'varying float vDepth;',
        'uniform float uOpacity;',
        'void main() {',
        '  vec2 uv = gl_PointCoord - vec2(0.5);',
        '  float d = length(uv);',
        '  if (d > 0.5) discard;',
        '  float alpha = smoothstep(0.5, 0.14, d) * uOpacity * (1.0 - vDepth * 0.45);',
        '  gl_FragColor = vec4(vColor, alpha);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false
    });
  }

  function createShared3D(options) {
    const THREE = root.THREE;
    if (!THREE) return null;

    // Probe first so a browser without WebGL falls back to 2D quietly
    try {
      const probe = document.createElement('canvas');
      if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return null;
    } catch (_) {
      return null;
    }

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
      const w = Math.max(180, entry.container.clientWidth);
      const h = Math.max(160, entry.container.clientHeight);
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

    // --- Scene 1: Hero Multi-Topology Particle Universe ---
    function initHero(container, latticeData) {
      return registerScene('hero', container, function (THREE) {
        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(0x04141a, 0.036);

        const camera = new THREE.PerspectiveCamera(42, 1.4, 0.1, 100);
        camera.position.set(0, 1.2, 16.5);

        const basePoints = latticeData || root.LabSpecimens.sampleNumberSpaceLattice(12, 10, 12);
        const totalPts = Math.max(basePoints.length, 3240);

        const posCur = new Float32Array(totalPts * 3);
        const colors = new Float32Array(totalPts * 3);
        const sizes = new Float32Array(totalPts);

        // 6 deterministic topologies: 0=sphere, 1=sheet, 2=wave, 3=lattice, 4=streams, 5=matrix
        const targets = Array.from({ length: 6 }, () => new Float32Array(totalPts * 3));

        const cyan = new THREE.Color(0x38bdf8);
        const dim = new THREE.Color(0x274754);

        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        const nx = 15, ny = 12, nz = 18;

        for (let i = 0; i < totalPts; i++) {
          const sample = basePoints[i % basePoints.length];
          const isValid = sample.valid;

          // Only real verify() results are coloured: valid = cyan, everything else dim.
          const col = isValid ? cyan : dim;
          colors[i * 3] = col.r;
          colors[i * 3 + 1] = col.g;
          colors[i * 3 + 2] = col.b;
          sizes[i] = isValid ? 1.75 : 0.85;

          // 0: Fibonacci Sphere
          const tNorm = (i + 0.5) / totalPts;
          const yS = 1 - 2 * tNorm;
          const rS = Math.sqrt(Math.max(0, 1 - yS * yS));
          const theta = goldenAngle * i;
          const rad = isValid ? 5.65 : 5.2;
          targets[0][i * 3] = Math.cos(theta) * rS * rad;
          targets[0][i * 3 + 1] = yS * rad * 0.92;
          targets[0][i * 3 + 2] = Math.sin(theta) * rS * rad;

          // 1: Curved Particle Sheet
          const colIdx = i % 60;
          const rowIdx = Math.floor(i / 60);
          const u = (colIdx / 59 - 0.5) * 14.5;
          const v = (rowIdx / Math.max(1, Math.floor(totalPts / 60)) - 0.5) * 11.0;
          targets[1][i * 3] = u;
          targets[1][i * 3 + 1] = Math.sin(u * 0.42) * 1.4 + Math.cos(v * 0.48) * 0.9 + (isValid ? 0.35 : 0);
          targets[1][i * 3 + 2] = v;

          // 2: Expanding Numerical Wave
          const ring = (i % 36) / 36 * Math.PI * 2;
          const layer = Math.floor(i / 36) / Math.max(1, Math.floor(totalPts / 36));
          const rWave = 1.2 + layer * 6.8;
          targets[2][i * 3] = Math.cos(ring) * rWave;
          targets[2][i * 3 + 1] = Math.sin(rWave * 1.3) * 1.35 + (isValid ? 0.45 : -0.2);
          targets[2][i * 3 + 2] = Math.sin(ring) * rWave;

          // 3: Dense Coordinate Lattice
          const lx = (i % nx) - (nx - 1) / 2;
          const ly = (Math.floor(i / nx) % ny) - (ny - 1) / 2;
          const lz = (Math.floor(i / (nx * ny)) % nz) - (nz - 1) / 2;
          targets[3][i * 3] = lx * 0.92;
          targets[3][i * 3 + 1] = ly * 0.82;
          targets[3][i * 3 + 2] = lz * 0.72;

          // 4: Separated Numerical Streams
          const stream = i % 5;
          const sPos = ((i / totalPts) - 0.5) * 15.0;
          targets[4][i * 3] = sPos;
          targets[4][i * 3 + 1] = (stream - 2) * 1.75 + Math.sin(sPos * 0.7 + stream) * 0.45;
          targets[4][i * 3 + 2] = Math.cos(sPos * 0.6 + stream * 1.2) * 2.4;

          // 5: Reassembled Digit Structure (compact matrix)
          targets[5][i * 3] = ((i % 24) - 11.5) * 0.56;
          targets[5][i * 3 + 1] = ((Math.floor(i / 24) % 15) - 7) * 0.56;
          targets[5][i * 3 + 2] = (Math.floor(i / 360) - 4) * 0.9;

          posCur[i * 3] = targets[0][i * 3];
          posCur[i * 3 + 1] = targets[0][i * 3 + 1];
          posCur[i * 3 + 2] = targets[0][i * 3 + 2];
        }

        const geo = new THREE.BufferGeometry();
        const posAttr = new THREE.BufferAttribute(posCur, 3);
        geo.setAttribute('position', posAttr);
        geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
        geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

        const mat = makeParticleShaderMaterial(THREE, maxDpr);
        const cloud = new THREE.Points(geo, mat);
        // Rig lets the whole structure sit right of the hero statement on wide screens
        const rig = new THREE.Group();
        scene.add(rig);
        rig.add(cloud);

        // Coordinate bounding frame + axis ticks
        const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(13.6, 10.2, 13.6));
        const boxLine = new THREE.LineSegments(boxGeo, new THREE.LineBasicMaterial({ color: 0x173844, transparent: true, opacity: 0.65 }));
        rig.add(boxLine);

        const tickPts = [];
        for (let t = -6; t <= 6; t += 2) {
          tickPts.push(new THREE.Vector3(t, -5.1, 6.8), new THREE.Vector3(t, -5.45, 6.8));
          tickPts.push(new THREE.Vector3(-6.8, -5.1, t), new THREE.Vector3(-7.15, -5.1, t));
        }
        const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
        const tickLine = new THREE.LineSegments(tickGeo, new THREE.LineBasicMaterial({ color: 0x587480 }));
        rig.add(tickLine);

        // Subtle embedded 3D digit markers belonging to the particle structure
        const digitGroup = new THREE.Group();
        const markerSpec = [
          { d: '9', x: -4.4, y: 2.2, z: 2.4, s: 'base' },
          { d: '7', x: 3.8, y: 2.8, z: -1.8, s: 'caught' },
          { d: '8', x: -2.6, y: -2.4, z: 3.1, s: 'base' },
          { d: '0', x: 4.2, y: -1.9, z: 2.0, s: 'base' }
        ];
        markerSpec.forEach(function (m) {
          const plane = new THREE.Mesh(
            new THREE.PlaneGeometry(0.65, 0.82),
            new THREE.MeshBasicMaterial({ map: makeDigitTexture(m.d, m.s), transparent: true, opacity: 0.72, side: THREE.DoubleSide })
          );
          plane.position.set(m.x, m.y, m.z);
          digitGroup.add(plane);
        });
        rig.add(digitGroup);

        const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
        let scrollMorph = 0;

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
          setScrollMorph(p) {
            scrollMorph = Math.max(0, Math.min(1, p));
          },
          update(t) {
            const targetShift = camera.aspect > 1.3 ? Math.min(4.2, (camera.aspect - 1.3) * 5.5) : 0;
            rig.position.x += (targetShift - rig.position.x) * 0.2;
            pointer.x += (pointer.tx - pointer.x) * 0.06;
            pointer.y += (pointer.ty - pointer.y) * 0.06;

            // Morph smoothly across the 6 topologies using time + scroll
            const phase = options.reducedMotion ? 0 : (t * 0.11 + scrollMorph * 4.0) % 6;
            const idxA = Math.floor(phase) % 6;
            const idxB = (idxA + 1) % 6;
            const frac = phase - Math.floor(phase);
            const blend = frac * frac * (3 - 2 * frac);

            const aArr = targets[idxA];
            const bArr = targets[idxB];
            for (let i = 0; i < totalPts * 3; i++) {
              posCur[i] += ((aArr[i] + (bArr[i] - aArr[i]) * blend) - posCur[i]) * 0.14;
            }
            posAttr.needsUpdate = true;
            mat.uniforms.uTime.value = options.reducedMotion ? 0 : t;

            const drift = options.reducedMotion ? 0.35 : t * 0.045;
            cloud.rotation.y = drift + pointer.x * 0.05;
            cloud.rotation.x = 0.18 + pointer.y * 0.04;
            boxLine.rotation.y = cloud.rotation.y;
            boxLine.rotation.x = cloud.rotation.x;
            tickLine.rotation.y = cloud.rotation.y;
            tickLine.rotation.x = cloud.rotation.x;
            digitGroup.rotation.y = cloud.rotation.y;
            digitGroup.rotation.x = cloud.rotation.x;
            digitGroup.children.forEach(function (child) {
              child.quaternion.copy(camera.quaternion);
            });
          }
        };
      });
    }

    // --- Scene 2: Blind Spots 13 Digit Blocks + Arcs + Reactive Ribbon + Gate ---
    function initBlindSpots(container, steps) {
      return registerScene('blindSpots', container, function (THREE) {
        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(0x04141a, 0.026);

        const camera = new THREE.PerspectiveCamera(36, 1.8, 0.1, 100);
        camera.position.set(0, 1.15, 16.5);
        camera.lookAt(0, 0, 0);

        scene.add(new THREE.AmbientLight(0xd7edf2, 0.9));
        const dirLight = new THREE.DirectionalLight(0xffffff, 0.65);
        dirLight.position.set(3, 6, 8);
        scene.add(dirLight);

        const base = steps[0].baseNumber;
        const count = base.length;
        const spacing = 1.12;
        const startX = -((count - 1) * spacing) / 2 - 0.4;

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

        // Reactive particle ribbon behind the 13 digit blocks
        const rCount = 780;
        const rPos = new Float32Array(rCount * 3);
        const rCol = new Float32Array(rCount * 3);
        const rSize = new Float32Array(rCount);
        const baseColor = new THREE.Color(0x274754);
        const cyanColor = new THREE.Color(0x38bdf8);
        const amberColor = new THREE.Color(0xf59e0b);

        for (let i = 0; i < rCount; i++) {
          const rx = startX - 1.2 + (i / rCount) * (count * spacing + 2.8);
          const ry = ((i % 13) - 6) * 0.34;
          const rz = -1.6 - ((i % 7) * 0.35);
          rPos[i * 3] = rx;
          rPos[i * 3 + 1] = ry;
          rPos[i * 3 + 2] = rz;
          rCol[i * 3] = baseColor.r;
          rCol[i * 3 + 1] = baseColor.g;
          rCol[i * 3 + 2] = baseColor.b;
          rSize[i] = 1.1;
        }
        const rGeo = new THREE.BufferGeometry();
        const rPosAttr = new THREE.BufferAttribute(rPos, 3);
        const rColAttr = new THREE.BufferAttribute(rCol, 3);
        rGeo.setAttribute('position', rPosAttr);
        rGeo.setAttribute('aColor', rColAttr);
        rGeo.setAttribute('aSize', new THREE.BufferAttribute(rSize, 1));
        const rMat = makeParticleShaderMaterial(THREE, maxDpr);
        rMat.uniforms.uWaveAmp.value = 0.16;
        const ribbon = new THREE.Points(rGeo, rMat);
        scene.add(ribbon);

        // Curved trajectory arc line for swaps
        const arcPts = Array.from({ length: 28 }, () => new THREE.Vector3());
        const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
        const arcMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0 });
        const arcLine = new THREE.Line(arcGeo, arcMat);
        scene.add(arcLine);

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
          animState.stepIndex = Math.max(0, Math.min(steps.length - 1, stepIndex));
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
          update(t) {
            // Fit the 13 blocks + gate into ~78% of the view width and keep the row
            // left of the right-edge switch-nav on wide screens.
            const rowMin = startX - 0.6;
            const rowMax = gateX + 0.4;
            const rowCenter = (rowMin + rowMax) / 2;
            const navShift = camera.aspect > 1.2 ? 1.6 : 0;
            const halfW = (rowMax - rowMin) / 2 / 0.78 + navShift;
            const fitZ = halfW / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
            const camZ = Math.max(16.5, fitZ);
            if (Math.abs(camera.position.z - camZ) > 0.01 || camera.position.x !== rowCenter + navShift) {
              camera.position.set(rowCenter + navShift, 1.15 * (camZ / 16.5), camZ);
              camera.lookAt(rowCenter + navShift, 0, 0);
            }

            const step = steps[animState.stepIndex];
            const p = easeInOut(animState.progress);
            const hitSet = new Set(step.positions);
            const hitState = step.valid ? 'slipped' : 'caught';
            const targetCol = step.valid ? amberColor : cyanColor;

            for (let i = 0; i < count; i++) {
              const b = blocks[i];
              let x = b.homeX;
              let y = 0;
              let z = 0;
              let rotX = 0;
              let rotY = 0;
              let scale = 1;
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
                } else if (step.motion === 'morph') {
                  rotY = p * Math.PI * 2;
                  scale = 1 + Math.sin(p * Math.PI) * 0.18;
                  y = Math.sin(p * Math.PI) * 0.35;
                  if (p >= 0.5) {
                    displayDigit = step.mutated[i];
                    visualState = hitState;
                  }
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
              b.mesh.scale.set(scale, scale, scale);

              if (b.digit !== displayDigit || b.state !== visualState) {
                b.digit = displayDigit;
                b.state = visualState;
                b.faceMat.map = getTex(displayDigit, visualState);
                b.faceMat.needsUpdate = true;
              }
            }

            // Update swap trajectory arc
            if (step.motion === 'swap' && step.positions.length === 2) {
              const xA = blocks[step.positions[0]].homeX;
              const xB = blocks[step.positions[1]].homeX;
              const posAttr = arcGeo.attributes.position;
              for (let k = 0; k < 28; k++) {
                const u = k / 27;
                posAttr.setXYZ(
                  k,
                  xA + (xB - xA) * u,
                  Math.sin(u * Math.PI) * 1.12,
                  Math.sin(u * Math.PI) * 0.9
                );
              }
              posAttr.needsUpdate = true;
              arcMat.color.setHex(step.valid ? 0xf59e0b : 0x38bdf8);
              arcMat.opacity = 0.65;
            } else {
              arcMat.opacity = 0;
            }

            // Update reactive ribbon colors near hit positions
            rMat.uniforms.uTime.value = options.reducedMotion ? 0 : t;
            const hitXs = step.positions.map((idx) => blocks[idx] ? blocks[idx].homeX : 0);
            for (let i = 0; i < rCount; i++) {
              const rx = rPos[i * 3];
              let near = false;
              for (let h = 0; h < hitXs.length; h++) {
                if (Math.abs(rx - hitXs[h]) < 1.25) near = true;
              }
              const c = near ? targetCol : baseColor;
              rCol[i * 3] = c.r;
              rCol[i * 3 + 1] = c.g;
              rCol[i * 3 + 2] = c.b;
            }
            rColAttr.needsUpdate = true;

            const gateColor = step.valid ? 0xf59e0b : 0x38bdf8;
            const activeGate = p > 0.65 ? 1 : 0.35;
            gateMat.color.setHex(gateColor);
            gatePlane.material.color.setHex(gateColor);
            gatePlane.material.opacity = 0.08 + activeGate * 0.22;
          }
        };
      });
    }

    // --- Scene 3/4/6/Lab: Ambient Data-Driven Particle Stage ---
    function initAmbientField(name, container, config) {
      return registerScene(name, container, function (THREE) {
        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(0x04141a, 0.045);

        const camera = new THREE.PerspectiveCamera(42, 1.8, 0.1, 100);
        camera.position.set(0, 0.4, 13.5);

        const count = (config && config.count) || 960;
        const pos = new Float32Array(count * 3);
        const col = new Float32Array(count * 3);
        const size = new Float32Array(count);

        const cyan = new THREE.Color(0x38bdf8);
        const amber = new THREE.Color(0xf59e0b);
        const dim = new THREE.Color(0x274754);

        let mode = (config && config.mode) || 'wave';
        let highlightIdx = -1;
        let pulseState = null;

        function computeLayout(nextMode) {
          mode = nextMode || mode;
          for (let i = 0; i < count; i++) {
            const u = (i / count - 0.5) * 16.0;
            let x = u;
            let y = 0;
            let z = 0;
            if (mode === 'lattice' || mode === 'gs1') {
              x = ((i % 32) - 15.5) * 0.48;
              y = (Math.floor(i / 32) - 14.5) * 0.32;
              z = Math.sin(x * 0.6) * 0.6;
            } else if (mode === 'ring' || mode === 'verhoeff') {
              const ang = (i / count) * Math.PI * 2 * 3;
              const r = 2.4 + (i % 5) * 0.72;
              x = Math.cos(ang) * r * 1.45;
              y = Math.sin(ang) * r * 0.78;
              z = ((i % 9) - 4) * 0.35;
            } else if (mode === 'streams' || mode === 'isbn10') {
              const lane = i % 6;
              x = u;
              y = (lane - 2.5) * 1.15;
              z = Math.cos(u * 0.5 + lane) * 1.4;
            } else {
              // wave / luhn / converge
              x = u;
              y = Math.sin(u * 0.55 + (i % 7)) * 1.85;
              z = Math.cos(u * 0.45 + (i % 5)) * 1.85;
            }
            pos[i * 3] = x;
            pos[i * 3 + 1] = y;
            pos[i * 3 + 2] = z;

            // decorative field: cyan accents only; amber is reserved for real 'slipped' highlights
            const c = i % 10 === 0 ? cyan : dim;
            col[i * 3] = c.r;
            col[i * 3 + 1] = c.g;
            col[i * 3 + 2] = c.b;
            size[i] = i % 10 === 0 ? 1.55 : 0.9;
          }
        }

        computeLayout(mode);

        const geo = new THREE.BufferGeometry();
        const posAttr = new THREE.BufferAttribute(pos, 3);
        const colAttr = new THREE.BufferAttribute(col, 3);
        const sizeAttr = new THREE.BufferAttribute(size, 1);
        geo.setAttribute('position', posAttr);
        geo.setAttribute('aColor', colAttr);
        geo.setAttribute('aSize', sizeAttr);

        const mat = makeParticleShaderMaterial(THREE, maxDpr);
        mat.uniforms.uOpacity.value = 0.75;
        const pts = new THREE.Points(geo, mat);
        scene.add(pts);

        return {
          scene,
          camera,
          setMode(nextMode) {
            computeLayout(nextMode);
            posAttr.needsUpdate = true;
            colAttr.needsUpdate = true;
            sizeAttr.needsUpdate = true;
          },
          setHighlight(idx, state) {
            highlightIdx = idx;
            pulseState = state || null;
            const accent = pulseState === 'slipped' ? amber : cyan;
            for (let i = 0; i < count; i++) {
              const band = highlightIdx >= 0 && (i % 16 === highlightIdx % 16);
              const c = band ? accent : (i % 10 === 0 ? cyan : dim);
              col[i * 3] = c.r;
              col[i * 3 + 1] = c.g;
              col[i * 3 + 2] = c.b;
              size[i] = band ? 2.2 : (i % 10 === 0 ? 1.45 : 0.85);
            }
            colAttr.needsUpdate = true;
            sizeAttr.needsUpdate = true;
          },
          update(t) {
            mat.uniforms.uTime.value = options.reducedMotion ? 0 : t;
            pts.rotation.y = options.reducedMotion ? 0.15 : Math.sin(t * 0.25) * 0.22;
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
      initAmbientField,
      renderOnce,
      ensureLoop,
      dispose
    };
  }

  root.LabScene3D = { createShared3D };
})(window);
