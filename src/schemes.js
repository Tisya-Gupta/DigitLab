/**
 * Check-digit calculation, verification, and step-by-step trace for
 * Luhn (Mod 10), GS1 Barcodes (Mod 10), ISBN-10 (Mod 11), and Verhoeff (D5).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ValidatorSchemes = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERHOEFF_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
  ];
  const VERHOEFF_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
  ];
  const VERHOEFF_INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

  function stripSeparators(raw) {
    if (typeof raw !== 'string') return '';
    return raw.trim().replace(/^ISBN(?:-?1[03])?\s*:?\s*/i, '').replace(/[\s-]+/g, '').toUpperCase();
  }

  function detectLuhnVariant(d) {
    const n = d.length;
    if (n === 15 && /^3[47]/.test(d)) return 'American Express (15d)';
    if (n === 15) return 'IMEI / 15-digit ID';
    if ((n === 13 || n === 16 || n === 19) && /^4/.test(d)) return 'Visa Card (' + n + 'd)';
    if (n === 16 && /^(5[1-5]|222[1-9]|22[3-9]|2[3-6]|27[01]|2720)/.test(d)) return 'Mastercard (16d)';
    if (n === 16 && /^(60|65|81|82|508)/.test(d)) return 'RuPay / Discover (16d)';
    if (n >= 13 && n <= 19) return 'Payment Card (' + n + 'd)';
    return 'Luhn ID (' + n + 'd)';
  }

  function detectGs1Variant(d) {
    if (d.length === 8) return 'EAN-8';
    if (d.length === 12) return 'UPC-A';
    if (d.length === 14) return 'GTIN-14';
    if (d.length === 13) {
      if (d.startsWith('978') || d.startsWith('979')) return 'EAN-13 (ISBN-13)';
      if (d.startsWith('890')) return 'EAN-13 (GS1 India)';
      return 'EAN-13';
    }
    return 'GS1-' + d.length;
  }

  // Shared runner for Mod-10 and Mod-11 weighted sum schemes.
  function runSumScheme(schemeId, modulus, stepFn, normalized, variant) {
    const steps = [];
    let total = 0;

    for (let i = 0; i < normalized.length; i++) {
      const s = stepFn(normalized, i, normalized.length - 1 - i);
      total += s.contribution;
      steps.push({
        index: i,
        char: normalized[i],
        rule: s.rule,
        contribution: s.contribution,
        runningTotal: total,
        isCheckDigit: i === normalized.length - 1
      });
    }

    return { steps, total, remainder: total % modulus, modulus, variant };
  }

  function luhnStep(digits, i, posFromRight) {
    const d = Number(digits[i]);
    const doubled = posFromRight % 2 === 1;
    const raw = doubled ? d * 2 : d;
    return {
      rule: doubled ? (raw > 9 ? '×2 − 9' : '×2') : '×1',
      contribution: raw > 9 ? raw - 9 : raw
    };
  }

  function gs1Step(digits, i, posFromRight) {
    const w = posFromRight % 2 === 1 ? 3 : 1;
    return { rule: '×' + w, contribution: Number(digits[i]) * w };
  }

  function isbn10Step(code, i) {
    const ch = code[i];
    const w = 10 - i;
    return { rule: '×' + w, contribution: (ch === 'X' ? 10 : Number(ch)) * w };
  }

  function verhoeffTrace(digits) {
    const steps = new Array(digits.length);
    let c = 0;
    for (let pos = 0; pos < digits.length; pos++) {
      const i = digits.length - 1 - pos;
      const d = Number(digits[i]);
      const perm = VERHOEFF_P[pos % 8][d];
      c = VERHOEFF_D[c][perm];
      steps[i] = {
        index: i,
        char: digits[i],
        rule: 'p[' + (pos % 8) + '][' + d + ']=' + perm,
        contribution: c,
        runningTotal: c,
        isCheckDigit: pos === 0
      };
    }
    return { steps, total: c, remainder: c };
  }

  function badFormat(scheme, normalized, error) {
    return { valid: false, scheme, normalized, formatOk: false, error, steps: [] };
  }

  const SCHEMES = {
    luhn: {
      id: 'luhn',
      name: 'Luhn (Mod 10)',
      usedFor: 'Bank cards, IMEI, NPI, SIN',
      summary: 'Alternates weights 1 and 2 from right to left, folding doubled digits > 9.',
      allowedChars: '0-9',
      verifyPlaceholder: 'Enter card number, 15-digit IMEI, or numeric ID',
      computePlaceholder: 'Enter payload digits without final check digit',
      verify(raw) {
        const norm = stripSeparators(raw);
        if (norm.length < 2 || !/^[0-9]+$/.test(norm)) {
          return badFormat('luhn', norm, 'Luhn requires at least 2 digits (spaces/hyphens allowed).');
        }
        const trace = runSumScheme('luhn', 10, luhnStep, norm, detectLuhnVariant(norm));
        const expected = this.compute(norm.slice(0, -1)).checkDigit;
        return Object.assign(trace, {
          valid: trace.remainder === 0,
          scheme: 'luhn',
          normalized: norm,
          payload: norm.slice(0, -1),
          actualCheckDigit: norm.slice(-1),
          expectedCheckDigit: expected,
          formatOk: true
        });
      },
      compute(rawPayload) {
        const payload = stripSeparators(rawPayload);
        if (payload.length < 1 || !/^[0-9]+$/.test(payload)) {
          return { ok: false, scheme: 'luhn', error: 'Luhn payload requires at least 1 digit.' };
        }
        const rem = runSumScheme('luhn', 10, luhnStep, payload + '0', '').remainder;
        const checkDigit = String((10 - rem) % 10);
        const fullNumber = payload + checkDigit;
        return {
          ok: true,
          scheme: 'luhn',
          variant: detectLuhnVariant(fullNumber),
          payload,
          checkDigit,
          fullNumber,
          steps: runSumScheme('luhn', 10, luhnStep, fullNumber, '').steps
        };
      }
    },

    gs1: {
      id: 'gs1',
      name: 'GS1 Barcode (Mod 10)',
      usedFor: 'EAN-13, UPC-A, EAN-8, ISBN-13',
      summary: 'Alternates weights 1 and 3 from right to left modulo 10.',
      allowedChars: '0-9',
      verifyPlaceholder: 'Enter 8, 12, 13, or 14-digit product barcode',
      computePlaceholder: 'Enter 7, 11, 12, or 13-digit barcode payload',
      verify(raw) {
        const norm = stripSeparators(raw);
        if (norm.length < 2 || !/^[0-9]+$/.test(norm)) {
          return badFormat('gs1', norm, 'GS1 barcodes require at least 2 digits (typically 8, 12, 13, or 14).');
        }
        const trace = runSumScheme('gs1', 10, gs1Step, norm, detectGs1Variant(norm));
        const expected = this.compute(norm.slice(0, -1)).checkDigit;
        return Object.assign(trace, {
          valid: trace.remainder === 0,
          scheme: 'gs1',
          normalized: norm,
          payload: norm.slice(0, -1),
          actualCheckDigit: norm.slice(-1),
          expectedCheckDigit: expected,
          formatOk: true
        });
      },
      compute(rawPayload) {
        const payload = stripSeparators(rawPayload);
        if (payload.length < 1 || !/^[0-9]+$/.test(payload)) {
          return { ok: false, scheme: 'gs1', error: 'GS1 payload requires at least 1 digit.' };
        }
        const rem = runSumScheme('gs1', 10, gs1Step, payload + '0', '').remainder;
        const checkDigit = String((10 - rem) % 10);
        const fullNumber = payload + checkDigit;
        return {
          ok: true,
          scheme: 'gs1',
          variant: detectGs1Variant(fullNumber),
          payload,
          checkDigit,
          fullNumber,
          steps: runSumScheme('gs1', 10, gs1Step, fullNumber, '').steps
        };
      }
    },

    isbn10: {
      id: 'isbn10',
      name: 'ISBN-10 (Mod 11)',
      usedFor: '10-character Book IDs',
      summary: 'Weights positions 10 down to 1 modulo 11; uses X for remainder 10.',
      allowedChars: '0-9 (plus X at check position)',
      verifyPlaceholder: 'Enter 10-character ISBN-10 (hyphens allowed)',
      computePlaceholder: 'Enter first 9 digits of an ISBN-10',
      verify(raw) {
        const norm = stripSeparators(raw);
        if (!/^[0-9]{9}[0-9X]$/.test(norm)) {
          return badFormat('isbn10', norm, 'ISBN-10 must be 9 digits followed by 0-9 or X.');
        }
        const trace = runSumScheme('isbn10', 11, isbn10Step, norm, 'ISBN-10');
        const expected = this.compute(norm.slice(0, 9)).checkDigit;
        return Object.assign(trace, {
          valid: trace.remainder === 0,
          scheme: 'isbn10',
          normalized: norm,
          payload: norm.slice(0, 9),
          actualCheckDigit: norm.slice(9),
          expectedCheckDigit: expected,
          formatOk: true
        });
      },
      compute(rawPayload) {
        const payload = stripSeparators(rawPayload);
        if (!/^[0-9]{9}$/.test(payload)) {
          return { ok: false, scheme: 'isbn10', error: 'ISBN-10 payload must be 9 digits.' };
        }
        let sum = 0;
        for (let i = 0; i < 9; i++) sum += Number(payload[i]) * (10 - i);
        const rem = (11 - (sum % 11)) % 11;
        const checkDigit = rem === 10 ? 'X' : String(rem);
        const fullNumber = payload + checkDigit;
        return {
          ok: true,
          scheme: 'isbn10',
          variant: 'ISBN-10',
          payload,
          checkDigit,
          fullNumber,
          steps: runSumScheme('isbn10', 11, isbn10Step, fullNumber, 'ISBN-10').steps
        };
      }
    },

    verhoeff: {
      id: 'verhoeff',
      name: 'Verhoeff (Dihedral D5)',
      usedFor: '12-digit National IDs, Banknotes',
      summary: 'Non-commutative dihedral group D5 multiplication with position permutations.',
      allowedChars: '0-9',
      verifyPlaceholder: 'Enter 12-digit or multi-digit Verhoeff ID',
      computePlaceholder: 'Enter ID payload digits without final check digit',
      verify(raw) {
        const norm = stripSeparators(raw);
        if (norm.length < 2 || !/^[0-9]+$/.test(norm)) {
          return badFormat('verhoeff', norm, 'Verhoeff requires at least 2 digits.');
        }
        const trace = verhoeffTrace(norm);
        const expected = this.compute(norm.slice(0, -1)).checkDigit;
        return Object.assign(trace, {
          valid: trace.remainder === 0,
          scheme: 'verhoeff',
          variant: norm.length === 12 ? '12-digit Verhoeff ID' : 'Verhoeff D5 ID (' + norm.length + 'd)',
          modulus: 'D5',
          normalized: norm,
          payload: norm.slice(0, -1),
          actualCheckDigit: norm.slice(-1),
          expectedCheckDigit: expected,
          formatOk: true
        });
      },
      compute(rawPayload) {
        const payload = stripSeparators(rawPayload);
        if (payload.length < 1 || !/^[0-9]+$/.test(payload)) {
          return { ok: false, scheme: 'verhoeff', error: 'Verhoeff payload requires at least 1 digit.' };
        }
        let c = 0;
        for (let offset = 0; offset < payload.length; offset++) {
          const d = Number(payload[payload.length - 1 - offset]);
          c = VERHOEFF_D[c][VERHOEFF_P[(offset + 1) % 8][d]];
        }
        const checkDigit = String(VERHOEFF_INV[c]);
        const fullNumber = payload + checkDigit;
        return {
          ok: true,
          scheme: 'verhoeff',
          variant: fullNumber.length === 12 ? '12-digit Verhoeff ID' : 'Verhoeff D5 ID (' + fullNumber.length + 'd)',
          payload,
          checkDigit,
          fullNumber,
          steps: verhoeffTrace(fullNumber).steps
        };
      }
    }
  };

  function getScheme(id) {
    if (!SCHEMES[id]) throw new Error('Unknown check-digit scheme: ' + id);
    return SCHEMES[id];
  }

  function listSchemes() {
    return Object.values(SCHEMES).map((s) => ({
      id: s.id,
      name: s.name,
      usedFor: s.usedFor,
      summary: s.summary,
      allowedChars: s.allowedChars,
      verifyPlaceholder: s.verifyPlaceholder,
      computePlaceholder: s.computePlaceholder
    }));
  }

  return {
    SCHEMES,
    stripSeparators,
    listSchemes,
    getScheme,
    verify: (id, input) => getScheme(id).verify(input),
    computeCheckDigit: (id, payload) => getScheme(id).compute(payload)
  };
});
