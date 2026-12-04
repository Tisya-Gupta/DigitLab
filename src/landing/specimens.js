/**
 * Pure runtime helpers for the landing experience (UMD so Node tests and browser share it).
 * Computes real statistics, searches for real mutations that slip through or get caught,
 * and builds comparison matrices & number-space samples from ValidatorSchemes and ValidatorSimulator.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../schemes'), require('../simulator'));
  } else {
    root.LabSpecimens = factory(root.ValidatorSchemes, root.ValidatorSimulator);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (schemes, simulator) {
  'use strict';

  const SPECIMENS = {
    ean13Book: { scheme: 'gs1', number: '9780131103627', label: 'GS1 EAN-13 (9780131103627)' },
    luhnImei: { scheme: 'luhn', number: '490154203237518', label: 'Luhn 15-digit IMEI (490154203237518)' },
    isbn10Book: { scheme: 'isbn10', number: '080442957X', label: 'ISBN-10 (080442957X)' },
    verhoeffId: { scheme: 'verhoeff', number: '273948510628', label: 'Verhoeff 12-digit ID (273948510628)' }
  };

  function findExampleMutation(schemeId, number, category, wantSlipped) {
    const sim = simulator.simulateErrors(schemeId, number, { categories: [category] });
    if (!sim.ok) return null;
    const bucket = sim.categories[category];
    if (!bucket) return null;

    if (wantSlipped) {
      if (bucket.slippedExamples.length === 0) return null;
      const hit = bucket.slippedExamples[0];
      return {
        category,
        mutated: hit.mutated,
        positions: hit.positions,
        description: hit.description,
        reason: hit.reason,
        verification: schemes.verify(schemeId, hit.mutated)
      };
    }

    if (bucket.caughtExamples.length === 0) return null;
    const hit = bucket.caughtExamples[0];
    return {
      category,
      mutated: hit.mutated,
      positions: hit.positions,
      description: hit.description,
      reason: 'Rejected by check digit.',
      verification: schemes.verify(schemeId, hit.mutated)
    };
  }

  /**
   * Build the 5 Blind-Spot scroll steps dynamically by searching the simulator
   * for actual caught/slipped mutations on the 13-digit GS1 specimen.
   */
  function buildBlindSpotSteps() {
    const base = SPECIMENS.ean13Book.number;
    const scheme = SPECIMENS.ean13Book.scheme;

    const specs = [
      { key: 'a', category: 'single_digit', title: '(a) One wrong digit', wantSlipped: false, motion: 'flip' },
      { key: 'b', category: 'adjacent_swap', title: '(b) Adjacent swap', wantSlipped: true, motion: 'swap' },
      { key: 'c', category: 'jump_swap', title: '(c) Jump swap', wantSlipped: true, motion: 'swap' },
      { key: 'd', category: 'twin_error', title: '(d) Twin error', wantSlipped: true, motion: 'dual' },
      { key: 'e', category: 'phonetic_error', title: '(e) Phonetic pair', wantSlipped: false, motion: 'morph' }
    ];

    return specs.map(function (s) {
      let found = findExampleMutation(scheme, base, s.category, s.wantSlipped);
      if (!found && s.fallbackCategory) {
        found = findExampleMutation(scheme, base, s.fallbackCategory, s.wantSlipped);
      }
      if (!found) {
        found = findExampleMutation(scheme, base, s.category, !s.wantSlipped);
      }

      // Always verify through schemes.verify so readout reflects real computation
      const verification = schemes.verify(scheme, found.mutated);
      return {
        key: s.key,
        title: s.title,
        motion: s.motion,
        category: found.category,
        baseNumber: base,
        mutated: found.mutated,
        positions: found.positions,
        description: found.description,
        reason: found.reason,
        valid: verification.valid,
        total: verification.total,
        remainder: verification.remainder,
        modulus: verification.modulus
      };
    });
  }

  /**
   * Sample a 3D lattice of short numbers and test each with real GS1 verify().
   * Used by the Hero 3D point lattice so valid cyan points reflect real checksums.
   */
  function sampleNumberSpaceLattice(nx, ny, nz) {
    const points = [];
    const prefix = '9780131103';
    let idx = 0;

    for (let z = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          const tail = String(idx % 1000).padStart(3, '0');
          const res = schemes.verify('gs1', prefix + tail);
          points.push({ x, y, z, valid: res.valid });
          idx += 1;
        }
      }
    }
    return points;
  }

  function computeRuntimeCounters() {
    const gs1 = simulator.simulateErrors(SPECIMENS.ean13Book.scheme, SPECIMENS.ean13Book.number);
    const luhn = simulator.simulateErrors(SPECIMENS.luhnImei.scheme, SPECIMENS.luhnImei.number);
    const isbn10 = simulator.simulateErrors(SPECIMENS.isbn10Book.scheme, SPECIMENS.isbn10Book.number);
    const verhoeff = simulator.simulateErrors(SPECIMENS.verhoeffId.scheme, SPECIMENS.verhoeffId.number);

    const singleTested =
      gs1.categories.single_digit.tested +
      luhn.categories.single_digit.tested +
      isbn10.categories.single_digit.tested +
      verhoeff.categories.single_digit.tested;
    const singleCaught =
      gs1.categories.single_digit.caught +
      luhn.categories.single_digit.caught +
      isbn10.categories.single_digit.caught +
      verhoeff.categories.single_digit.caught;

    return {
      singleDigitCatchRate: (singleCaught / singleTested) * 100,
      singleDigitSpecimen: 'Across 4 schemes (' + singleCaught + '/' + singleTested + ' mutations)',
      gs1AdjacentCatchRate: gs1.categories.adjacent_swap.catchRate,
      gs1AdjacentSpecimen: SPECIMENS.ean13Book.label + ' (' + gs1.categories.adjacent_swap.caught + '/' + gs1.categories.adjacent_swap.tested + ')',
      verhoeffAdjacentCatchRate: verhoeff.categories.adjacent_swap.catchRate,
      verhoeffAdjacentSpecimen: SPECIMENS.verhoeffId.label + ' (' + verhoeff.categories.adjacent_swap.caught + '/' + verhoeff.categories.adjacent_swap.tested + ')'
    };
  }

  function buildSchemeMachines() {
    const order = [
      { id: 'luhn', spec: SPECIMENS.luhnImei, mode: 'weighted' },
      { id: 'gs1', spec: SPECIMENS.ean13Book, mode: 'weighted' },
      { id: 'isbn10', spec: SPECIMENS.isbn10Book, mode: 'weighted' },
      { id: 'verhoeff', spec: SPECIMENS.verhoeffId, mode: 'table' }
    ];

    return order.map(function (item) {
      const v = schemes.verify(item.id, item.spec.number);
      const meta = schemes.getScheme(item.id);
      return {
        id: item.id,
        name: meta.name,
        mode: item.mode,
        number: v.normalized,
        label: item.spec.label,
        variant: v.variant,
        modulus: v.modulus,
        total: v.total,
        remainder: v.remainder,
        valid: v.valid,
        steps: v.steps
      };
    });
  }

  function buildMethodReport(rawPayload) {
    const payload = schemes.stripSeparators(rawPayload || '482910537');
    const exhaustive = simulator.simulateErrors(SPECIMENS.ean13Book.scheme, SPECIMENS.ean13Book.number);

    const classes = Object.values(exhaustive.categories).map(function (c) {
      return {
        id: c.id,
        label: c.label,
        shortLabel: c.shortLabel,
        tested: c.tested,
        caught: c.caught,
        slipped: c.slipped
      };
    });

    const comparison = ['luhn', 'gs1', 'isbn10', 'verhoeff'].map(function (id) {
      const calc = schemes.computeCheckDigit(id, payload);
      const sim = simulator.simulateErrors(id, calc.fullNumber);
      const twin = sim.categories.twin_error;
      const phon = sim.categories.phonetic_error;
      const tpTested = twin.tested + phon.tested;
      const tpCaught = twin.caught + phon.caught;

      return {
        id,
        name: schemes.getScheme(id).name,
        fullNumber: calc.fullNumber,
        singleRate: sim.categories.single_digit.catchRate,
        adjacentRate: sim.categories.adjacent_swap.catchRate,
        jumpRate: sim.categories.jump_swap.catchRate,
        twinPhoneticRate: tpTested > 0 ? (tpCaught / tpTested) * 100 : null,
        overallRate: sim.overallCatchRate,
        totalTested: sim.totalTested,
        totalSlipped: sim.totalSlipped
      };
    });

    return {
      specimenLabel: SPECIMENS.ean13Book.label,
      totalMutations: exhaustive.totalTested,
      classes,
      payload,
      comparison
    };
  }

  return {
    SPECIMENS,
    findExampleMutation,
    buildBlindSpotSteps,
    sampleNumberSpaceLattice,
    computeRuntimeCounters,
    buildSchemeMachines,
    buildMethodReport
  };
});
