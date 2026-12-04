#!/usr/bin/env node
'use strict';

const schemes = require('./schemes');
const simulator = require('./simulator');

function padRight(s, w) {
  return String(s).padEnd(w);
}

function padLeft(s, w) {
  return String(s).padStart(w);
}

function printUsage() {
  console.log([
    'Barcode & Card Number Validator Lab (CLI)',
    '',
    'Usage:',
    '  node src/cli.js verify <scheme> <number> [--json]',
    '  node src/cli.js compute <scheme> <payload> [--json]',
    '  node src/cli.js simulate <scheme> <valid-number> [--limit N] [--json]',
    '  node src/cli.js schemes',
    '',
    'Schemes: luhn, gs1, isbn10, verhoeff'
  ].join('\n'));
}

function parseArgs(argv) {
  const positional = [];
  let json = false;
  let limit = 12;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--limit') {
      const next = argv[++i];
      if (!next || !/^[0-9]+$/.test(next)) throw new Error('--limit requires a non-negative integer.');
      limit = Number(next);
    } else if (arg === '-h' || arg === '--help') return { help: true };
    else if (arg.startsWith('-')) throw new Error('Unknown option: ' + arg);
    else positional.push(arg);
  }

  return { help: false, positional, json, limit };
}

function runVerify(schemeId, input, asJson) {
  const res = schemes.verify(schemeId, input);
  if (asJson) {
    console.log(JSON.stringify(res, null, 2));
    return res.valid ? 0 : 1;
  }
  if (!res.formatOk) {
    console.error('Invalid format (' + schemeId + '): ' + res.error);
    return 1;
  }
  console.log((res.valid ? 'VALID' : 'INVALID') + ' [' + schemes.getScheme(schemeId).name + ' / ' + res.variant + ']');
  console.log('Normalized : ' + res.normalized);
  console.log('Check digit: actual=' + res.actualCheckDigit + ', expected=' + res.expectedCheckDigit);
  console.log('Evaluation : total/state=' + res.total + ', mod ' + res.modulus + ' -> ' + res.remainder);
  return res.valid ? 0 : 1;
}

function runCompute(schemeId, payload, asJson) {
  const res = schemes.computeCheckDigit(schemeId, payload);
  if (asJson) {
    console.log(JSON.stringify(res, null, 2));
    return res.ok ? 0 : 1;
  }
  if (!res.ok) {
    console.error('Error (' + schemeId + '): ' + res.error);
    return 1;
  }
  console.log('Scheme     : ' + schemes.getScheme(schemeId).name);
  console.log('Payload    : ' + res.payload);
  console.log('Check digit: ' + res.checkDigit);
  console.log('Complete   : ' + res.fullNumber);
  return 0;
}

function runSimulate(schemeId, input, limit, asJson) {
  const res = simulator.simulateErrors(schemeId, input);
  if (asJson) {
    console.log(JSON.stringify(res, null, 2));
    return res.ok ? 0 : 1;
  }
  if (!res.ok) {
    console.error('Simulation blocked: ' + res.error);
    return 1;
  }

  console.log('Error Simulation: ' + res.schemeName + ' (' + res.normalized + ')');
  console.log(
    'Tested ' + res.totalTested + ' mistakes | Caught: ' + res.totalCaught +
    ' (' + res.overallCatchRate.toFixed(1) + '%) | Unnoticed: ' + res.totalSlipped + '\n'
  );
  console.log(padRight('Category', 26) + padLeft('Tested', 8) + padLeft('Caught', 8) + padLeft('Missed', 9) + padLeft('Catch %', 9));
  console.log('-'.repeat(60));

  for (const c of Object.values(res.categories)) {
    const rate = c.catchRate === null ? 'n/a' : c.catchRate.toFixed(1) + '%';
    console.log(padRight(c.shortLabel, 26) + padLeft(c.tested, 8) + padLeft(c.caught, 8) + padLeft(c.slipped, 9) + padLeft(rate, 9));
  }

  if (res.slipped.length > 0 && limit > 0) {
    const shown = res.slipped.slice(0, limit);
    console.log('\nUnnoticed blind spots (showing ' + shown.length + ' of ' + res.slipped.length + '):');
    for (const item of shown) {
      console.log('  - [' + item.categoryLabel + '] ' + item.mutated + ' (' + item.description + ')');
      console.log('    Why: ' + item.reason);
    }
  }
  return 0;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  if (args.help || args.positional.length === 0) {
    printUsage();
    process.exit(0);
  }

  const [cmd, a, b] = args.positional;
  try {
    if (cmd === 'schemes') {
      schemes.listSchemes().forEach((s) => console.log(padRight(s.id, 10) + padRight(s.name, 26) + s.usedFor));
      process.exit(0);
    }
    if (cmd === 'verify' && b !== undefined) process.exit(runVerify(a, b, args.json));
    if (cmd === 'compute' && b !== undefined) process.exit(runCompute(a, b, args.json));
    if (cmd === 'simulate' && b !== undefined) process.exit(runSimulate(a, b, args.limit, args.json));
    if (cmd === 'verify' || cmd === 'compute' || cmd === 'simulate') {
      throw new Error('Usage: ' + cmd + ' <scheme> <number>');
    }
    throw new Error('Unknown command: ' + cmd);
  } catch (err) {
    console.error('Error: ' + err.message);
    process.exit(1);
  }
}

if (require.main === module) main();
