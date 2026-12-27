// Parses every JavaScript file, and every inline <script> in index.html, without running them.
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const jsIn = (dir) => readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => `${dir}/${f}`);
let failed = 0, count = 0;

function check(name, code, type) {
  count++;
  const r = spawnSync(process.execPath, [`--input-type=${type}`, '--check', '-'], { input: code, encoding: 'utf8' });
  if (r.status !== 0) { failed++; console.error(`✗ ${name}\n${r.stderr || r.error}`); }
}

for (const f of [...jsIn('api'), ...jsIn('tests')]) check(f, readFileSync(f, 'utf8'), 'module');
// These two are loaded with a plain <script src>, so they are classic scripts, not modules.
for (const f of ['demo-backend.js', 'interview-room.js']) check(f, readFileSync(f, 'utf8'), 'commonjs');

const html = readFileSync('index.html', 'utf8');
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const [, attrs, code] = m;
  const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1];
  if (/\bsrc\s*=/i.test(attrs) || (type && !/^(module|text\/javascript)$/i.test(type))) continue;
  // Pad with blank lines so errors show the real line number in index.html.
  const start = m.index + m[0].indexOf('>') + 1;
  check('index.html', '\n'.repeat(html.slice(0, start).split('\n').length - 1) + code, type === 'module' ? 'module' : 'commonjs');
}

console.log(`${count - failed} of ${count} scripts parsed`);
process.exit(failed ? 1 : 0);
