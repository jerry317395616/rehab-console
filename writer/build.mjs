import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import vue from '@vitejs/plugin-vue';
import { build } from 'vite';

const files = [
  'build.mjs',
  'README.md',
  'COPYING',
  'package.json',
  'package-lock.json',
  'CoreEditor.vue',
  'entry.js',
  ...readdirSync('extensions').map((name) => `extensions/${name}`),
];
const source = JSON.stringify(
  Object.fromEntries(files.map((name) => [name, readFileSync(name, 'utf8')])),
);
const builds = await build({
  configFile: false,
  publicDir: false,
  plugins: [vue()],
  define: {
    'process.env.NODE_ENV': '"production"',
    __WRITER_CODE__: JSON.stringify(gzipSync(source).toString('base64')),
  },
  build: {
    write: false,
    lib: { entry: 'entry.js', name: 'Writer', formats: ['iife'] },
    rollupOptions: { output: { inlineDynamicImports: true } },
    target: 'es2022',
    minify: 'esbuild',
  },
});
const output = (Array.isArray(builds) ? builds : [builds]).flatMap(
  (b) => b.output,
);
const css = output
  .filter((o) => o.fileName.endsWith('.css'))
  .map((o) => o.source)
  .join('\n');
const js = output.find((o) => o.type === 'chunk' && o.isEntry).code;
mkdirSync('../public', { recursive: true });
writeFileSync(
  '../public/physician-writer.js',
  '/* Frappe Writer clinical edition · AGPL-3.0 · Source in editor */\n' +
    'document.head.appendChild(document.createElement("style")).textContent=' +
    JSON.stringify(css) +
    ';\n' +
    js,
);
