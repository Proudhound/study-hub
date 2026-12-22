import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const template = await readFile(new URL('./sw.template.js', import.meta.url), 'utf8');
async function walk(dir) {
  const paths = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) paths.push(...await walk(path));
    else if (entry.isFile() && entry.name !== 'sw.js') paths.push(path);
  }
  return paths;
}
// Preserve copyright notices of distributed runtime code and Vite's generated helpers.
const licenses = await Promise.all(['react/LICENSE', 'react-dom/LICENSE', 'scheduler/LICENSE', 'vite/LICENSE.md'].map(async (path) => {
  const value = await readFile(new URL('../../../node_modules/' + path, import.meta.url), 'utf8');
  return `--- ${path} ---\n${value}`;
}));
await writeFile(resolve(dist, 'THIRD_PARTY_NOTICES.txt'), licenses.join('\n\n'));
const files = (await walk(dist)).sort();
const assets = files.map((path) => '/' + relative(dist, path).split(sep).join('/'));
const staticFiles = new Set(['/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/THIRD_PARTY_NOTICES.txt']);
if ([...staticFiles].some((path) => !assets.includes(path))) throw new Error('Incomplete PWA build');
if (assets.some((path) => !staticFiles.has(path) && !/^\/assets\/[A-Za-z0-9_-]+\.(?:js|css)$/.test(path))) {
  throw new Error('Unexpected public build asset; review the explicit precache allowlist');
}
const hash = createHash('sha256').update(template);
for (let i = 0; i < files.length; i++) {
  hash.update(assets[i]).update('\0').update(await readFile(files[i])).update('\0');
}
const version = hash.digest('hex').slice(0, 24);
await writeFile(resolve(dist, 'sw.js'), template.replace('__BUILD_VERSION__', JSON.stringify(version)).replace('__BUILD_ASSETS__', JSON.stringify(assets)));
console.log(`Study Hub shell ${version}: ${assets.length} static assets`);
