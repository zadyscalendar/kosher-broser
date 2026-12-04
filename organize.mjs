// Puts files that were uploaded without folders back where Next.js expects them.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

const places = {
  'page.tsx': 'app/page.tsx',
  'layout.tsx': 'app/layout.tsx',
  'globals.css': 'app/globals.css',
  'engine.ts': 'lib/engine.ts',
  'rules.ts': 'lib/rules.ts',
  'net.ts': 'lib/net.ts',
  'rewrite.ts': 'lib/rewrite.ts',
  'screens.ts': 'lib/screens.ts',
  'client-scripts.ts': 'lib/client-scripts.ts',
  'manifest.json': 'public/manifest.json',
  'sw.js': 'public/sw.js',
  'offline.html': 'public/offline.html',
  'assetlinks.json': 'public/.well-known/assetlinks.json',
  'icon-192.png': 'public/icons/icon-192.png',
  'icon-512.png': 'public/icons/icon-512.png',
  'maskable-512.png': 'public/icons/maskable-512.png',
};

function put(from, to) {
  if (!existsSync(from)) {
    if (existsSync(to)) return;
    throw new Error(`Missing file: ${from}`);
  }
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  console.log(`${from} -> ${to}`);
}

for (const [from, to] of Object.entries(places)) put(from, to);

// The four route files share a name, so each is recognised by what is inside it.
const routes = { proxy: 'pdfScreen', rules: 'export async function POST', search: 'duckduckgo', rss: 'rss-parser' };
const files = readdirSync('.').filter((f) => /^route( ?\(\d+\))?\.ts$/.test(f));
for (const [name, marker] of Object.entries(routes)) {
  const to = `app/api/${name}/route.ts`;
  const from = files.find((f) => readFileSync(f, 'utf8').includes(marker));
  if (from) put(from, to);
  else if (!existsSync(to)) throw new Error(`Missing the ${name} route file`);
}

// On Vercel only: remove the loose originals so they are not type-checked.
if (process.env.VERCEL) {
  for (const f of [...Object.keys(places), ...files]) if (/\.tsx?$/.test(f)) rmSync(f, { force: true });
}
