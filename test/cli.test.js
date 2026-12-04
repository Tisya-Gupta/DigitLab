'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const CLI_PATH = path.join(__dirname, '..', 'src', 'cli.js');

function runCli(args) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], { encoding: 'utf8' });
}

test('CLI verify succeeds with exit code 0 on valid number and 1 on invalid', () => {
  const ok = runCli(['verify', 'luhn', '79927398713', '--json']);
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).valid, true);

  const bad = runCli(['verify', 'luhn', '79927398714', '--json']);
  assert.equal(bad.status, 1);
  const parsed = JSON.parse(bad.stdout);
  assert.equal(parsed.valid, false);
  assert.equal(parsed.expectedCheckDigit, '3');
});

test('CLI compute calculates check digit accurately', () => {
  const res = runCli(['compute', 'isbn10', '080442957', '--json']);
  assert.equal(res.status, 0);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.checkDigit, 'X');
  assert.equal(parsed.fullNumber, '080442957X');
});

test('CLI simulate reports caught and slipped mistakes', () => {
  const res = runCli(['simulate', 'gs1', '4006381333931', '--json']);
  assert.equal(res.status, 0);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.totalTested > 100);
  assert.ok(parsed.totalSlipped > 0);
});

test('CLI fails cleanly on bad flags or missing arguments', () => {
  assert.equal(runCli(['verify', 'luhn']).status, 1);
  assert.equal(runCli(['simulate', 'luhn', '79927398713', '--limit', 'abc']).status, 1);
});
