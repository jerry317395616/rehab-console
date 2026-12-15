import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../writer/', import.meta.url));
process.chdir(cwd);
const hash = createHash('sha256')
  .update(readFileSync('package-lock.json'))
  .digest('hex');
const stamp = 'node_modules/.rehab-lock';
if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== hash) {
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath,
      'ci',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
    ],
    { cwd, stdio: 'inherit' },
  );
  writeFileSync(stamp, hash);
}
execFileSync(process.execPath, ['build.mjs'], { cwd, stdio: 'inherit' });
