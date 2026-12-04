/**
 * Typing-error simulator and blind-spot reporter.
 * Introduces deterministic mistakes into a valid number and classifies
 * which errors are caught vs. which slip through undetected.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./schemes'));
  } else {
    root.ValidatorSimulator = factory(root.ValidatorSchemes);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (schemes) {
  'use strict';

  const CATEGORY_META = {
    single_digit: {
      id: 'single_digit',
      label: 'Single-digit substitution',
      shortLabel: 'Single wrong digit',
      description: 'One digit mistyped as another (e.g. 4 -> 9).'
    },
    adjacent_swap: {
      id: 'adjacent_swap',
      label: 'Adjacent transposition',
      shortLabel: 'Adjacent swap',
      description: 'Two neighboring digits swapped (e.g. 09 -> 90).'
    },
    jump_swap: {
      id: 'jump_swap',
      label: 'Jump transposition',
      shortLabel: '2-apart swap',
      description: 'Two digits one apart swapped (e.g. 147 -> 741).'
    },
    twin_error: {
      id: 'twin_error',
      label: 'Twin digit substitution',
      shortLabel: 'Twin error (dd -> ee)',
      description: 'Repeated pair mistyped as another pair (e.g. 22 -> 55).'
    },
    phonetic_error: {
      id: 'phonetic_error',
      label: 'Phonetic (-teen / -ty)',
      shortLabel: 'Phonetic (1n <-> n0)',
      description: 'Dictation slip between 13..19 and 30..90 (e.g. 14 <-> 40).'
    }
  };

  function swapChars(str, i, j) {
    const arr = str.split('');
    [arr[i], arr[j]] = [arr[j], arr[i]];
    return arr.join('');
  }

  function generateMutations(schemeId, normalized, enabledCategories) {
    const active = new Set(
      Array.isArray(enabledCategories) && enabledCategories.length > 0
        ? enabledCategories
        : Object.keys(CATEGORY_META)
    );
    const len = normalized.length;
    const mutations = [];
    const seen = {};

    function add(category, mutated, positions, description) {
      if (!active.has(category) || mutated === normalized) return;
      seen[category] = seen[category] || new Set();
      if (seen[category].has(mutated)) return;
      seen[category].add(mutated);
      mutations.push({ category, mutated, positions, description });
    }

    if (active.has('single_digit')) {
      for (let i = 0; i < len; i++) {
        const choices = schemeId === 'isbn10' && i === len - 1 ? '0123456789X' : '0123456789';
        for (const ch of choices) {
          if (ch !== normalized[i]) {
            add('single_digit', normalized.slice(0, i) + ch + normalized.slice(i + 1), [i],
              'Pos ' + (i + 1) + ': ' + normalized[i] + ' -> ' + ch);
          }
        }
      }
    }

    if (active.has('adjacent_swap')) {
      for (let i = 0; i < len - 1; i++) {
        if (normalized[i] !== normalized[i + 1]) {
          add('adjacent_swap', swapChars(normalized, i, i + 1), [i, i + 1],
            'Swap pos ' + (i + 1) + '-' + (i + 2) + ': ' +
            normalized[i] + normalized[i + 1] + ' -> ' + normalized[i + 1] + normalized[i]);
        }
      }
    }

    if (active.has('jump_swap')) {
      for (let i = 0; i < len - 2; i++) {
        if (normalized[i] !== normalized[i + 2]) {
          add('jump_swap', swapChars(normalized, i, i + 2), [i, i + 2],
            'Swap pos ' + (i + 1) + ' & ' + (i + 3) + ': ' +
            normalized[i] + '_' + normalized[i + 2] + ' -> ' + normalized[i + 2] + '_' + normalized[i]);
        }
      }
    }

    if (active.has('twin_error')) {
      for (let i = 0; i < len - 1; i++) {
        const d = normalized[i];
        if (d === normalized[i + 1] && /[0-9]/.test(d)) {
          for (let e = 0; e <= 9; e++) {
            const es = String(e);
            if (es !== d) {
              add('twin_error', normalized.slice(0, i) + es + es + normalized.slice(i + 2), [i, i + 1],
                'Pos ' + (i + 1) + '-' + (i + 2) + ': ' + d + d + ' -> ' + es + es);
            }
          }
        }
      }
    }

    if (active.has('phonetic_error')) {
      for (let i = 0; i < len - 1; i++) {
        const pair = normalized.slice(i, i + 2);
        const swapped = /^1[3-9]$/.test(pair)
          ? pair[1] + '0'
          : (/^[3-9]0$/.test(pair) ? '1' + pair[0] : null);
        if (swapped) {
          add('phonetic_error', normalized.slice(0, i) + swapped + normalized.slice(i + 2), [i, i + 1],
            'Pos ' + (i + 1) + '-' + (i + 2) + ': ' + pair + ' -> ' + swapped);
        }
      }
    }

    return mutations;
  }

  function explainBlindSpot(schemeId, original, m) {
    const p = m.positions;
    if (schemeId === 'luhn') {
      if (m.category === 'adjacent_swap') {
        const pair = original[p[0]] + original[p[1]];
        if (pair === '09' || pair === '90') {
          return '0 and 9 contribute the same Luhn values whether doubled or not (2×9−9 = 9), so 09 <-> 90 keeps the same sum.';
        }
      }
      if (m.category === 'jump_swap') {
        return 'Positions ' + (p[0] + 1) + ' and ' + (p[1] + 1) + ' share the same Luhn weight (both ×1 or both ×2).';
      }
      if (m.category === 'twin_error') {
        return original.slice(p[0], p[0] + 2) + ' and ' + m.mutated.slice(p[0], p[0] + 2) +
          ' have the same combined Luhn sum modulo 10.';
      }
      return 'Total Luhn sum shifted by a multiple of 10.';
    }

    if (schemeId === 'gs1') {
      if (m.category === 'adjacent_swap') {
        const a = Number(original[p[0]]);
        const b = Number(original[p[1]]);
        return '|' + a + ' - ' + b + '| = 5, so alternating 1 and 3 weights shift the sum by 2×(' + (a - b) + ') ≡ 0 (mod 10).';
      }
      if (m.category === 'jump_swap') {
        return 'Positions ' + (p[0] + 1) + ' and ' + (p[1] + 1) + ' have identical GS1 weights (both ×1 or both ×3).';
      }
      return 'Combined GS1 weighted change is a multiple of 10.';
    }

    if (schemeId === 'isbn10') {
      return 'Weighted change across the altered digits is a multiple of 11.';
    }

    return 'Dihedral D5 transitions over the changed digits returned to the same intermediate state.';
  }

  function simulateErrors(schemeId, input, options) {
    const opts = options || {};
    const check = schemes.verify(schemeId, input);
    if (!check.formatOk || !check.valid) {
      return {
        ok: false,
        scheme: schemeId,
        error: check.error || 'Number must pass check-digit validation before simulating typing errors.'
      };
    }

    const categories = {};
    for (const [id, meta] of Object.entries(CATEGORY_META)) {
      categories[id] = {
        id: meta.id,
        label: meta.label,
        shortLabel: meta.shortLabel,
        tested: 0,
        caught: 0,
        caughtByFormat: 0,
        slipped: 0,
        catchRate: null,
        slippedExamples: [],
        caughtExamples: []
      };
    }

    const slipped = [];
    const caughtPreview = [];
    let totalTested = 0;
    let totalCaught = 0;
    let totalSlipped = 0;

    for (const m of generateMutations(schemeId, check.normalized, opts.categories)) {
      const verdict = schemes.verify(schemeId, m.mutated);
      const bucket = categories[m.category];
      bucket.tested += 1;
      totalTested += 1;

      if (verdict.valid) {
        bucket.slipped += 1;
        totalSlipped += 1;
        const entry = {
          category: m.category,
          categoryLabel: bucket.shortLabel,
          mutated: m.mutated,
          positions: m.positions,
          description: m.description,
          reason: explainBlindSpot(schemeId, check.normalized, m)
        };
        bucket.slippedExamples.push(entry);
        slipped.push(entry);
      } else {
        bucket.caught += 1;
        totalCaught += 1;
        if (!verdict.formatOk) bucket.caughtByFormat += 1;
        if (bucket.caughtExamples.length < 10) {
          const ex = {
            category: m.category,
            categoryLabel: bucket.shortLabel,
            mutated: m.mutated,
            positions: m.positions,
            description: m.description,
            caughtBy: verdict.formatOk ? 'check_digit' : 'format',
            remainder: verdict.formatOk ? verdict.remainder : null
          };
          bucket.caughtExamples.push(ex);
          caughtPreview.push(ex);
        }
      }
    }

    for (const b of Object.values(categories)) {
      b.catchRate = b.tested > 0 ? (b.caught / b.tested) * 100 : null;
    }

    return {
      ok: true,
      scheme: schemeId,
      schemeName: schemes.getScheme(schemeId).name,
      normalized: check.normalized,
      variant: check.variant,
      totalTested,
      totalCaught,
      totalSlipped,
      overallCatchRate: totalTested > 0 ? (totalCaught / totalTested) * 100 : 100,
      categories,
      slipped,
      caughtPreview
    };
  }

  return { CATEGORY_META, generateMutations, explainBlindSpot, simulateErrors };
});
