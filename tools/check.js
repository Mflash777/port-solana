// Syntax-checks every source file (client + server) with Node's parser.
//   node tools/check.js

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
const walk = (d) => {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) files.push(p);
  }
};
walk(path.join(ROOT, 'client', 'src'));
walk(path.join(ROOT, 'server'));
let bad = 0;
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) { bad++; console.error(`✗ ${path.relative(ROOT, f)}\n${e.stderr.toString()}`); }
}
console.log(bad ? `${bad} file(s) failed` : `All ${files.length} files parse OK`);
process.exit(bad ? 1 : 0);
