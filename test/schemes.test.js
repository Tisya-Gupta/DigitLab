'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const schemes = require('../src/schemes');

test('Luhn validates known vectors, detects card/ID variants, and rejects bad digits', () => {
  assert.equal(schemes.verify('luhn', '79927398713').valid, true);

  const visa = schemes.verify('luhn', '4532 0151 1283 0366');
  assert.equal(visa.valid, true);
  assert.match(visa.variant, /Visa/);

  const imei = schemes.verify('luhn', '4901-5420-3237-518');
  assert.equal(imei.valid, true);
  assert.match(imei.variant, /IMEI/);

  const bad = schemes.verify('luhn', '79927398714');
  assert.equal(bad.valid, false);
  assert.equal(bad.formatOk, true);
  assert.equal(bad.actualCheckDigit, '4');
  assert.equal(bad.expectedCheckDigit, '3');
});

test('Luhn computeCheckDigit round-trips and produces accurate trace', () => {
  const calc = schemes.computeCheckDigit('luhn', '7992739871');
  assert.equal(calc.ok, true);
  assert.equal(calc.checkDigit, '3');
  assert.equal(calc.fullNumber, '79927398713');

  const check = schemes.verify('luhn', calc.fullNumber);
  assert.equal(check.valid, true);
  assert.equal(check.steps.length, 11);
  assert.equal(check.steps.filter((s) => s.isCheckDigit).length, 1);
  assert.equal(check.steps[10].isCheckDigit, true);
  assert.equal(check.total % 10, 0);
});

test('GS1 validates real EAN-13, ISBN-13 Bookland, UPC-A, EAN-8 and computes check digits', () => {
  const book = schemes.verify('gs1', 'ISBN 978-0-13-110362-7');
  assert.equal(book.valid, true);
  assert.equal(book.normalized, '9780131103627');
  assert.match(book.variant, /ISBN-13/);

  const ean13 = schemes.verify('gs1', '4006381333931');
  assert.equal(ean13.valid, true);
  assert.equal(ean13.variant, 'EAN-13');

  const upca = schemes.verify('gs1', '036000291452');
  assert.equal(upca.valid, true);
  assert.equal(upca.variant, 'UPC-A');

  const ean8 = schemes.verify('gs1', '96385074');
  assert.equal(ean8.valid, true);
  assert.equal(ean8.variant, 'EAN-8');

  const calc = schemes.computeCheckDigit('gs1', '978013110362');
  assert.equal(calc.ok, true);
  assert.equal(calc.checkDigit, '7');
  assert.equal(calc.fullNumber, '9780131103627');

  const bad = schemes.verify('gs1', '4006381333932');
  assert.equal(bad.valid, false);
  assert.equal(bad.expectedCheckDigit, '1');
});

test('ISBN-10 handles real book ISBNs, ISBN prefix stripping, and trailing X', () => {
  assert.equal(schemes.verify('isbn10', 'ISBN 0-13-110362-8').valid, true);
  assert.equal(schemes.verify('isbn10', '0-306-40615-2').valid, true);
  assert.equal(schemes.verify('isbn10', '0-8044-2957-X').valid, true);
  assert.equal(schemes.verify('isbn10', '080442957x').valid, true);

  const calcX = schemes.computeCheckDigit('isbn10', '080442957');
  assert.equal(calcX.ok, true);
  assert.equal(calcX.checkDigit, 'X');
  assert.equal(calcX.fullNumber, '080442957X');

  const misplacedX = schemes.verify('isbn10', '08044295X7');
  assert.equal(misplacedX.valid, false);
  assert.equal(misplacedX.formatOk, false);
});

test('Verhoeff validates IDs and computes inverse check digits', () => {
  assert.equal(schemes.verify('verhoeff', '2363').valid, true);
  assert.equal(schemes.verify('verhoeff', '2739 4851 0628').valid, true);
  assert.equal(schemes.verify('verhoeff', '2739 4851 0623').valid, false);

  const calc = schemes.computeCheckDigit('verhoeff', '27394851062');
  assert.equal(calc.ok, true);
  assert.equal(calc.checkDigit, '8');
  assert.equal(calc.fullNumber, '273948510628');
});

test('listSchemes exposes metadata without hardcoded fake sample lists', () => {
  const list = schemes.listSchemes();
  assert.equal(list.length, 4);
  for (const s of list) {
    assert.ok(s.id && s.name && s.verifyPlaceholder && s.computePlaceholder);
    assert.equal(s.samples, undefined);
  }
});

test('Malformed inputs and unknown schemes fail cleanly', () => {
  assert.equal(schemes.verify('luhn', '').formatOk, false);
  assert.equal(schemes.verify('luhn', '5').formatOk, false);
  assert.equal(schemes.verify('luhn', '12ab34').formatOk, false);
  assert.equal(schemes.verify('gs1', 'abc').formatOk, false);
  assert.equal(schemes.verify('isbn10', '12345').formatOk, false);
  assert.equal(schemes.verify('verhoeff', '1').formatOk, false);

  assert.equal(schemes.computeCheckDigit('luhn', '').ok, false);
  assert.equal(schemes.computeCheckDigit('isbn10', '12345').ok, false);

  assert.throws(() => schemes.verify('unknown', '1234'), /Unknown check-digit scheme/);
});
