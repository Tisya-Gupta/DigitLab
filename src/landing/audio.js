/**
 * Optional Web Audio API synthesizer (OFF by default, zero audio files).
 * Provides a quiet low-frequency ambient harmonic drone and subtle discrete tones
 * for digit steps, swaps, scheme transitions, and caught/slipped gate verdicts.
 */
(function (root) {
  'use strict';

  function createAudioEngine() {
    let ctx = null;
    let master = null;
    let droneGain = null;
    let enabled = false;

    function ensureContext() {
      if (ctx) return true;
      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return false;

      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      filter.connect(master);

      droneGain = ctx.createGain();
      droneGain.gain.value = 0.032;
      droneGain.connect(filter);

      [110, 164.81].forEach(function (freq) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(droneGain);
        osc.start();
      });

      return true;
    }

    function setEnabled(next) {
      enabled = Boolean(next);
      if (enabled) {
        if (!ensureContext()) return false;
        if (ctx.state === 'suspended') ctx.resume();
        master.gain.setTargetAtTime(1.0, ctx.currentTime, 0.12);
      } else if (ctx && master) {
        master.gain.setTargetAtTime(0.0, ctx.currentTime, 0.08);
      }
      return enabled;
    }

    function ping(kind) {
      if (!enabled || !ctx || !master) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = kind === 'slipped' ? 'triangle' : 'sine';
      const freq =
        kind === 'slipped' ? 246.94 :
        kind === 'caught' ? 523.25 :
        kind === 'swap' ? 440.0 :
        kind === 'transition' ? 220.0 :
        392.0;

      osc.frequency.setValueAtTime(freq, now);
      if (kind === 'swap') {
        osc.frequency.exponentialRampToValueAtTime(349.23, now + 0.11);
      }

      const peak = kind === 'transition' ? 0.03 : 0.042;
      const dur = kind === 'transition' ? 0.18 : 0.14;

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    function suspendOnLeave() {
      if (ctx && ctx.state === 'running') {
        ctx.suspend().catch(function () {});
      }
    }

    if (typeof root.addEventListener === 'function') {
      root.addEventListener('pagehide', suspendOnLeave);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) suspendOnLeave();
        else if (enabled && ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
      });
    }

    return {
      isEnabled: function () { return enabled; },
      setEnabled: setEnabled,
      ping: ping
    };
  }

  root.LabAudio = { createAudioEngine };
})(window);
