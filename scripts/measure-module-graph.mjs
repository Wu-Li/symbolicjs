// Reports the built JavaScript reachable from the all-in-one entry and from a
// core-only entry (equations plus math.symbolic, no solvers), by following static
// relative imports through dist/. Run after `npm run build`. This is evidence for
// the subpath-export decision, not a bundler measurement.
import {readFileSync, statSync} from 'node:fs';
import {dirname, relative, resolve} from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const importPattern = /(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"](\.[^'"]+)['"]/g;

function reachable(entries) {
  const seen = new Set();
  const pending = entries.map((entry) => resolve(dist, entry));
  while (pending.length > 0) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(importPattern)) {
      pending.push(resolve(dirname(file), match[1]));
    }
  }
  const bytes = [...seen].reduce((total, file) => total + statSync(file).size, 0);
  return {modules: seen.size, bytes, files: [...seen].map((file) => relative(dist, file)).sort()};
}

const full = reachable(['index.js']);
const core = reachable([
  'equality-node.js',
  'parse-equation.js',
  'analysis.js',
  'core/symbolic-context.js'
]);
const solverOnly = full.files.filter((file) => !core.files.includes(file));
console.log(JSON.stringify({
  full: {modules: full.modules, bytes: full.bytes},
  core: {modules: core.modules, bytes: core.bytes},
  coreShare: Number((core.bytes / full.bytes).toFixed(3)),
  solverModules: solverOnly
}, null, 2));
