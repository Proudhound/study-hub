import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const asset = (path) => readFileSync(new URL('../apps/web/' + path, import.meta.url));
const manifest = JSON.parse(asset('public/manifest.webmanifest'));
const paths = ['/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/assets/index-test.js'];

function worker({ clients = [], failInstall = false } = {}) {
  const handlers = new Map(), deleted = [], responses = [], cached = [];
  let skipped = 0, claimed = 0;
  const cache = { addAll: async (requests) => { if (failInstall) throw Error('synthetic failure'); cached.push(...requests.map(r => new URL(r.url).pathname)); }, match: async () => ({ fromCache: true }) };
  const self = { location: { origin: 'https://example.invalid' }, addEventListener: (type, cb) => handlers.set(type, cb), clients: { matchAll: async () => clients, claim: async () => { claimed++; } }, skipWaiting: async () => { skipped++; } };
  const caches = { open: async () => cache, keys: async () => ['study-hub-app-shell-v1-old', 'study-hub-app-shell-v1-test', 'synthetic-other-cache'], delete: async (name) => { deleted.push(name); } };
  const code = asset('scripts/sw.template.js').toString().replace('__BUILD_VERSION__', '"test"').replace('__BUILD_ASSETS__', JSON.stringify(paths));
  vm.runInNewContext(code, { self, caches, URL, Request, fetch: async () => ({ fromNetwork: true }) });
  async function fire(type, details = {}) { let pending; handlers.get(type)({ ...details, waitUntil: (p) => { pending = p; }, respondWith: (p) => { responses.push(p); pending = p; } }); return await pending; }
  return { fire, deleted, cached, responses, get skipped() { return skipped; }, get claimed() { return claimed; } };
}

test('PWA manifest uses dedicated origin root and local PNG icons with matching sizes', () => {
  assert.equal(manifest.id, '/'); assert.equal(manifest.scope, '/'); assert.equal(manifest.start_url, '/'); assert.equal(manifest.display, 'standalone');
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(x => x.sizes === `${size}x${size}`);
    assert.equal(icon.src, `/icons/icon-${size}.png`);
    const buffer = asset('public' + icon.src);
    assert.equal(buffer.subarray(1,4).toString(), 'PNG');
    assert.equal(buffer.readUInt32BE(16), size); assert.equal(buffer.readUInt32BE(20), size);
  }
});
test('worker precaches allowlisted assets and does not force activation on install', async () => {
  const w = worker(); await w.fire('install'); assert.deepEqual(w.cached, paths); assert.equal(w.skipped, 0);
  await w.fire('activate'); assert.deepEqual(w.deleted, ['study-hub-app-shell-v1-old']); assert.equal(w.claimed, 1);
});
test('failed install cleans only its own candidate cache', async () => {
  const w = worker({ failInstall: true }); await assert.rejects(w.fire('install'), /synthetic failure/); assert.deepEqual(w.deleted, ['study-hub-app-shell-v1-test']); assert.equal(w.skipped, 0);
});
test('explicit update refuses multiple windows and activates for the sole requesting window', async () => {
  const messages = []; const source = { id: 'one', postMessage: (m) => messages.push(m.type) };
  const multi = worker({ clients: [source, { id: 'two' }] }); await multi.fire('message', { source, ports: [], data: { type: 'STUDY_HUB_ACTIVATE_UPDATE' } }); assert.equal(multi.skipped, 0); assert.deepEqual(messages, ['STUDY_HUB_UPDATE_BLOCKED']);
  const single = worker({ clients: [source] }); await single.fire('message', { source, ports: [], data: { type: 'STUDY_HUB_ACTIVATE_UPDATE' } }); assert.equal(single.skipped, 1);
});
test('worker never intercepts dynamic, cross-origin, query-specific or write requests', async () => {
  const w = worker();
  for (const [url, method] of [['https://example.invalid/api/private','GET'], ['https://other.invalid/index.html','GET'], ['https://example.invalid/assets/index-test.js?private=synthetic','GET'], ['https://example.invalid/index.html','POST']]) await w.fire('fetch', { request: { url, method, mode: 'cors' } });
  assert.equal(w.responses.length, 0);
  assert.deepEqual(await w.fire('fetch', { request: { url: 'https://example.invalid/', method: 'GET', mode: 'navigate' } }), { fromCache: true });
});
