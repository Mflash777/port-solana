// Builds dist/index.html: a single self-contained file (CSS + all game
// modules inlined, Three.js from the CDN) that can be opened by double-click
// or hosted on any static web host.
//
//   node tools/bundle.js            -> dist/index.html + dist/port-solana.js
//   node tools/bundle.js --cdn      -> bare imports rewritten to CDN URLs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'client', 'src');
const OUT = path.join(ROOT, 'dist');
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';
const direct = process.argv.includes('--cdn');

const modules = new Map(); // abs path -> {code, deps, bare, exports}
const IMPORT_RE = /^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?\s*$/;

function load(file) {
  if (modules.has(file)) return;
  const src = fs.readFileSync(file, 'utf8');
  const raw = src.split('\n');
  const lines = [];
  for (let i = 0; i < raw.length; i++) {
    let l = raw[i];
    if (/^import\s/.test(l) && !IMPORT_RE.test(l)) {
      while (i + 1 < raw.length && !IMPORT_RE.test(l)) l += ' ' + raw[++i].trim();
    }
    lines.push(l);
  }
  const deps = [], bare = [], body = [], exports = [];
  for (const line of lines) {
    const m = line.match(IMPORT_RE);
    if (m) {
      const spec = m[2];
      if (spec.startsWith('.')) deps.push(path.resolve(path.dirname(file), spec));
      else bare.push(line.trim());
      continue;
    }
    if (/^export\s*\{[^}]*\};?\s*$/.test(line)) continue; // re-export lists are not used across modules
    const ex = line.match(/^export\s+(?:async\s+)?(function\*?|class|const|let)\s+([A-Za-z_$][\w$]*)/);
    if (ex) { exports.push(ex[2]); body.push(line.replace(/^export\s+/, '')); continue; }
    body.push(line);
  }
  modules.set(file, { code: body.join('\n'), deps, bare, exports });
  for (const d of deps) load(d);
}

load(path.join(SRC, 'main.js'));

// topological order
const order = [];
const seen = new Set();
function visit(f, stack = []) {
  if (seen.has(f)) return;
  if (stack.includes(f)) throw new Error('Circular import: ' + [...stack, f].map((p) => path.relative(SRC, p)).join(' -> '));
  for (const d of modules.get(f).deps) visit(d, [...stack, f]);
  seen.add(f);
  order.push(f);
}
visit(path.join(SRC, 'main.js'));

// global export name collisions
const owner = new Map();
for (const f of order) {
  for (const e of modules.get(f).exports) {
    if (owner.has(e)) throw new Error(`Export "${e}" defined in both ${path.relative(SRC, owner.get(e))} and ${path.relative(SRC, f)}`);
    owner.set(e, f);
  }
}

const bareSet = new Set();
for (const f of order) for (const b of modules.get(f).bare) bareSet.add(b);
let header = [...bareSet].join('\n');
if (direct) header = header.replace(/from\s+'three'/g, `from '${CDN}build/three.module.js'`).replace(/from\s+'three\/addons\//g, `from '${CDN}examples/jsm/`);

let out = `// Port Solana — bundled build (${new Date().toISOString()})\n${header}\n`;
for (const f of order) {
  const m = modules.get(f);
  const name = path.relative(SRC, f).replace(/\\/g, '/');
  out += `\n// ---- ${name}\nconst { ${m.exports.join(', ')} } = (() => {\n${m.code}\nreturn { ${m.exports.join(', ')} };\n})();\n`;
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'port-solana.js'), out);
const css = fs.readFileSync(path.join(ROOT, 'client', 'style.css'), 'utf8');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Port Solana</title>
<style>${css}</style>
<script type="importmap">{"imports":{"three":"${CDN}build/three.module.js","three/addons/":"${CDN}examples/jsm/"}}</script>
</head>
<body>
<div id="app"></div>
<script type="module">
${out.replace(/<\/script>/g, '<\\/script>')}
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log(`Bundled ${order.length} modules -> dist/index.html (${(html.length / 1024).toFixed(0)} KB)`);
