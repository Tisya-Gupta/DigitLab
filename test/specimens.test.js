'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const specimens = require('../src/landing/specimens');
const schemes = require('../src/schemes');

test('findExampleMutation locates real slipped mutations without hardcoding', () => {
  const adj = specimens.findExampleMutation('gs1', '9780131103627', 'adjacent_swap', true);
  assert.ok(adj);
  assert.equal(adj.verification.valid, true);
  assert.notEqual(adj.mutated, '9780131103627');

  const jump = specimens.findExampleMutation('gs1', '9780131103627', 'jump_swap', true);
  assert.ok(jump);
  assert.equal(jump.verification.valid, true);

  const single = specimens.findExampleMutation('gs1', '9780131103627', 'single_digit', false);
  assert.ok(single);
  assert.equal(single.verification.valid, false);
  assert.notEqual(single.verification.remainder, 0);

  assert.equal(specimens.findExampleMutation('verhoeff', '273948510628', 'adjacent_swap', true), null);
  assert.equal(schemes.verify('verhoeff', '273948510628').valid, true);
});

test('buildBlindSpotSteps generates 5 dynamically verified steps for Blind Spots scene', () => {
  const steps = specimens.buildBlindSpotSteps();
  assert.equal(steps.length, 5);
  assert.equal(steps[0].valid, false); // single wrong digit caught
  assert.equal(steps[1].valid, true);  // adjacent swap slipped
  assert.equal(steps[2].valid, true);  // jump swap slipped
  assert.equal(steps[3].valid, true);  // twin error slipped
  assert.equal(steps[4].valid, false); // phonetic substitution caught
  assert.equal(steps[4].category, 'phonetic_error');

  for (const s of steps) {
    const recheck = schemes.verify('gs1', s.mutated);
    assert.equal(s.valid, recheck.valid);
    assert.equal(s.total, recheck.total);
    assert.equal(s.remainder, recheck.remainder);
    assert.ok(s.positions.length >= 1);
  }
});

test('sampleNumberSpaceLattice verifies each lattice point using real GS1 check', () => {
  const pts = specimens.sampleNumberSpaceLattice(5, 4, 2);
  assert.equal(pts.length, 40);
  const validCount = pts.filter((p) => p.valid).length;
  // Exactly 1 in 10 consecutive 3-digit tails ends in a valid GS1 check digit
  assert.equal(validCount, 4);
});

test('computeRuntimeCounters computes exact runtime rates from simulator', () => {
  const counters = specimens.computeRuntimeCounters();
  assert.equal(counters.singleDigitCatchRate, 100);
  assert.ok(counters.gs1AdjacentCatchRate > 80 && counters.gs1AdjacentCatchRate < 100);
  assert.equal(counters.verhoeffAdjacentCatchRate, 100);
  assert.match(counters.gs1AdjacentSpecimen, /9780131103627/);
  assert.match(counters.verhoeffAdjacentSpecimen, /273948510628/);
});

test('buildSchemeMachines returns real verify() traces for all 4 schemes', () => {
  const machines = specimens.buildSchemeMachines();
  assert.equal(machines.length, 4);
  assert.deepEqual(machines.map((m) => m.id), ['luhn', 'gs1', 'isbn10', 'verhoeff']);
  for (const m of machines) {
    assert.equal(m.valid, true);
    assert.equal(m.remainder, 0);
    assert.equal(m.steps.length, m.number.length);
  }
  assert.equal(machines[3].mode, 'table');
});

test('buildMethodReport computes exhaustive counts and 4-scheme comparison', () => {
  const report = specimens.buildMethodReport('482910537');
  assert.equal(report.payload, '482910537');
  assert.equal(report.classes.length, 5);
  assert.equal(report.totalMutations, 149);
  assert.equal(report.comparison.length, 4);

  for (const row of report.comparison) {
    assert.equal(schemes.verify(row.id, row.fullNumber).valid, true);
    assert.equal(row.singleRate, 100);
  }
});
