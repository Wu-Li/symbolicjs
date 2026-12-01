import {execFileSync} from 'node:child_process';
import {mkdtempSync, readdirSync, renameSync, rmSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
// A sibling of dist keeps relative source-map paths valid after the rename.
const output = mkdtempSync(join(root, '.dist-'));
try {
  const tsc = fileURLToPath(new URL('bin/tsc', import.meta.resolve('typescript/package.json')));
  execFileSync(process.execPath, [
    tsc, '-p', 'tsconfig.build.json', '--emitDeclarationOnly', '--outDir', output
  ], {cwd: root, stdio: 'inherit'});

  const source = join(root, 'src');
  // Emit JavaScript for the same .ts modules selected by tsconfig.build.json.
  const modules = readdirSync(output, {recursive: true})
    .filter((file) => file.endsWith('.d.ts'))
    .map((file) => join(source, file.replace(/\.d\.ts$/, '.ts')));
  await build({
    absWorkingDir: root,
    entryPoints: modules,
    outbase: source,
    outdir: output,
    tsconfig: 'tsconfig.build.json',
    target: 'es2022',
    platform: 'neutral',
    format: 'esm',
    sourcemap: true,
    sourcesContent: false
  });

  rmSync(dist, {recursive: true, force: true});
  renameSync(output, dist);
} finally {
  rmSync(output, {recursive: true, force: true});
}
