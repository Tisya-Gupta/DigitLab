'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const REQUIRED_PATHS = [
  'index.html',
  'lab.html',
  'theme.css',
  'landing.css',
  'styles.css',
  'app.js',
  'src/schemes.js',
  'src/simulator.js',
  'src/cli.js',
  'src/transition.js',
  'src/landing/specimens.js',
  'src/landing/scene3d.js',
  'src/landing/fallback2d.js',
  'src/landing/audio.js',
  'src/landing/landing.js',
  'vendor/three.min.js',
  'src/chrome.js',
  'src/lab-rings.js',
  'src/landing/motion.js',
  'vendor/fonts/hanken-grotesk-var.woff2',
  'vendor/fonts/jetbrains-mono-var.woff2',
  'vendor/fonts/OFL-HankenGrotesk.txt',
  'vendor/fonts/OFL-JetBrainsMono.txt'
];

for (const rel of REQUIRED_PATHS) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
    console.error('Build failed: missing or empty required file:', rel);
    process.exit(1);
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
for (const rel of REQUIRED_PATHS) {
  const src = path.join(ROOT, rel);
  const dst = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

console.log('Built ' + REQUIRED_PATHS.length + ' static assets into dist/');
