'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const schemes = require('../src/schemes');
const simulator = require('../src/simulator');

test('All schemes catch 100% of single-digit substitutions', () => {
  const cases = [
    ['luhn', '4532015112830366'],
    ['gs1', '4006381333931'],
    ['isbn10', '080442957X'],
    ['verhoeff', '273948510628']
  ];

  for (const [schemeId, validCode] of cases) {
    const sim = simulator.simulateErrors(schemeId, validCode, { categories: ['single_digit'] });
    assert.equal(sim.ok, true);
    assert.equal(sim.categories.single_digit.slipped, 0);
    assert.equal(sim.categories.single_digit.catchRate, 100);
  }
});

test('Luhn blind spots: 09<->90 swap, all jump swaps, and twin 22<->55 slip through', () => {
  const valid = schemes.computeCheckDigit('luhn', '4092218').fullNumber;
  const sim = simulator.simulateErrors('luhn', valid);
  assert.equal(sim.ok, true);

  const adjSlipped = sim.categories.adjacent_swap.slippedExamples;
  assert.equal(adjSlipped.length, 1);
  assert.ok(adjSlipped[0].mutated.startsWith('490'));

  assert.ok(sim.categories.jump_swap.tested > 0);
  assert.equal(sim.categories.jump_swap.caught, 0);

  const twinSlipped = sim.categories.twin_error.slippedExamples;
  assert.ok(twinSlipped.some((e) => e.mutated.includes('40955')));
});

test('GS1 blind spots: adjacent swaps differing by 5 and all jump swaps slip through', () => {
  const valid = schemes.computeCheckDigit('gs1', '400168133393').fullNumber;
  const sim = simulator.simulateErrors('gs1', valid);
  assert.equal(sim.ok, true);

  const adjSlipped = sim.categories.adjacent_swap.slippedExamples;
  assert.ok(adjSlipped.some((e) => e.mutated.startsWith('40061')));
  assert.ok(sim.categories.jump_swap.tested > 0);
  assert.equal(sim.categories.jump_swap.caught, 0);
});

test('ISBN-10 catches 100% of adjacent swaps and jump swaps', () => {
  const sim = simulator.simulateErrors('isbn10', '080442957X');
  assert.equal(sim.ok, true);
  assert.equal(sim.categories.adjacent_swap.slipped, 0);
  assert.equal(sim.categories.jump_swap.slipped, 0);
  assert.ok(sim.categories.adjacent_swap.caughtByFormat >= 1);
});

test('Verhoeff catches 100% of single-digit and adjacent-swap errors', () => {
  const sim = simulator.simulateErrors('verhoeff', '273948510628');
  assert.equal(sim.ok, true);
  assert.equal(sim.categories.single_digit.slipped, 0);
  assert.equal(sim.categories.adjacent_swap.slipped, 0);
});

test('Phonetic error (-teen/-ty) generator detects 13<->30 style mutations', () => {
  const valid = schemes.computeCheckDigit('luhn', '514308').fullNumber;
  const sim = simulator.simulateErrors('luhn', valid, { categories: ['phonetic_error'] });
  assert.equal(sim.ok, true);
  assert.equal(sim.categories.phonetic_error.tested, 2);
});

test('Simulation refuses invalid base numbers', () => {
  const sim = simulator.simulateErrors('luhn', '79927398714');
  assert.equal(sim.ok, false);
});
