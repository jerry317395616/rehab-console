import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const { repository } = JSON.parse(
  await fs.readFile(path.join(project, 'package.json'), 'utf8'),
);
const git = (...args) =>
  execFileSync('git', args, { cwd: project, encoding: 'utf8' }).trim();
if (git('status', '--porcelain', '--untracked-files=no')) {
  throw new Error('Commit tracked frontend changes before packaging a release');
}
const source = {
  repository: repository.url,
  commit: git('rev-parse', '--verify', 'HEAD'),
};
const output = path.resolve(
  process.argv[2] || path.join(project, '.temp', `rehab-console-${Date.now()}`),
);
const assetPrefix = `/console-assets/${source.commit}/`;
execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
  cwd: project,
  env: { ...process.env, REHAB_CONSOLE_RELEASE: source.commit },
  stdio: 'inherit',
});
const dist = path.join(project, 'dist');
const html = await fs.readFile(path.join(dist, 'index.html'), 'utf8');
const scripts = [
  ...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g),
].map((item) => item[1]);
const styles = [
  ...html.matchAll(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/g),
].map((item) => item[1]);
if (
  !scripts.length ||
  [...scripts, ...styles].some((url) => !url.startsWith(assetPrefix))
) {
  throw new Error('Build contains an unexpected frontend resource origin');
}
const files = {};
async function hashFiles(directory) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (file === path.join(dist, 'manifest.json')) continue;
    if (entry.isDirectory()) await hashFiles(file);
    else
      files[path.relative(dist, file).replaceAll('\\', '/')] = createHash(
        'sha256',
      )
        .update(await fs.readFile(file))
        .digest('hex');
  }
}
await hashFiles(dist);
if (
  [...scripts, ...styles].some((url) => !files[url.slice(assetPrefix.length)])
) {
  throw new Error('Release page references a missing asset');
}
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.mkdir(output);
await fs.cp(dist, output, { recursive: true });
await fs.writeFile(
  path.join(output, 'manifest.json'),
  JSON.stringify({ source, assetPrefix, scripts, styles, files }, null, 2),
);
console.log(
  JSON.stringify({
    output,
    source,
    scripts,
    styles,
    files: Object.keys(files).length,
  }),
);
