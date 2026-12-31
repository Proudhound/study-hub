import { createMetadata, validateMetadata, ContractError } from '../../packages/data-contract/src/record.ts';
import { insertNew, guardedChange } from '../../packages/data-contract/src/revision.ts';
import { inspectDatabase, openContract } from '../../packages/data-contract/src/schema.ts';

const parent = { ...createMetadata({ uuid: () => '11111111-2222-4333-8444-555555555555', now: () => new Date('2026-01-01T00:00:00.000Z') }), label: 'Synthetic parent' };
const child = { ...createMetadata({ uuid: () => '22222222-3333-4444-8555-666666666666', now: () => new Date('2026-01-01T00:00:00.000Z') }), parentId: parent.id, label: 'Synthetic child' };
const migration1 = { version: 1, *run(db) {
  db.createObjectStore('meta', { keyPath: 'key' });
  db.createObjectStore('parents', { keyPath: 'id' });
  db.createObjectStore('children', { keyPath: 'id' });
} };
const migration2 = { version: 2, *run(db, tx) {
  const store = tx.objectStore('children');
  store.createIndex('byParent', 'parentId');
  for (const row of yield store.getAll()) yield store.put({ ...row, migrated: true });
} };
const migration3 = { version: 3, *run(db, tx) {
  yield tx.objectStore('meta').put({ key: 'synthetic-marker', value: 3 });
} };
function schema(version, mode = 'normal') {
  const steps = [migration1, migration2, migration3].slice(0, version);
  if (mode === 'bad-reference') steps[1] = { version: 2, *run(db, tx) { yield tx.objectStore('children').put({ ...child, parentId: 'missing' }); } };
  if (mode === 'throw') steps[1] = { version: 2, *run(db, tx) { yield tx.objectStore('parents').clear(); throw new Error('Synthetic intentional failure'); } };
  if (mode === 'missing-step') steps.splice(1, 1);
  if (mode === 'unordered-migration-invalid' || mode === 'unordered-migration-valid') steps[1] = { version: 2, *run(db, tx) {
    const store = tx.objectStore('children');
    store.createIndex('byParent', 'parentId');
    const rows = yield store.getAll();
    for (const row of rows) {
      const earlier = store.put({ ...row, migrated: true, parentId: mode === 'unordered-migration-invalid' ? 'missing' : row.parentId });
      const later = store.get(row.id);
      yield later;
      yield earlier;
    }
  } };
  if (mode === 'suppressed-request-event') steps[1] = { version: 2, *run(db, tx) {
    const store = tx.objectStore('children');
    store.createIndex('byParent', 'parentId');
    const request = store.put({ ...child, parentId: 'missing' });
    request.addEventListener('success', event => event.stopImmediatePropagation());
    yield request;
  } };
  if (mode === 'completed-request-error' || mode === 'native-request-error') steps[1] = { version: 2, *run(db, tx) {
    const store = tx.objectStore('children');
    if (mode === 'native-request-error') {
      yield store.put({ ...child, parentId: 'missing' });
      yield store.add(child); // duplicate key; native transaction abort
      return;
    }
    const earlier = store.add(child); // duplicate key
    earlier.addEventListener('error', event => event.preventDefault());
    const later = store.put({ ...child, parentId: 'missing' });
    yield later;
    yield earlier;
  } };
  if (mode === 'nonnative-request') steps[1] = { version: 2, *run(db, tx) {
    yield tx.objectStore('children').put({ ...child, parentId: 'missing' });
    yield { transaction: tx, readyState: 'done', result: null };
  } };
  if (mode === 'native-quota-error') steps[1] = { version: 2, *run(db, tx) {
    const buffer = new Uint8Array(4 * 1024 * 1024);
    // Incompressible synthetic bytes, not any private or imported material.
    for (let i = 0; i < buffer.length; i += 65536) crypto.getRandomValues(buffer.subarray(i, i + 65536));
    const store = tx.objectStore('children');
    store.createIndex('byParent', 'parentId');
    yield store.put({ ...child, syntheticPayload: buffer });
  } };
  if (mode === 'cursor-migration') steps[1] = { version: 2, *run(db, tx) {
    const store = tx.objectStore('children');
    store.createIndex('byParent', 'parentId');
    const request = store.openCursor();
    let cursor = yield request;
    while (cursor) {
      yield cursor.update({ ...cursor.value, migrated: true });
      cursor.continue();
      cursor = yield request;
    }
  } };
  if (mode === 'unordered-initial-invalid') steps[0] = { version: 1, *run(db, tx) {
    yield* migration1.run(db, tx);
    yield tx.objectStore('children').add(child);
  } };
  return { version, steps, stores: ['meta', 'parents', 'children'], *validate(db, tx) {
    let parents, children;
    if (mode === 'unordered-validation' || mode === 'unordered-initial-invalid') {
      const earlier = tx.objectStore('parents').getAll();
      const later = tx.objectStore('children').getAll();
      children = yield later;
      parents = yield earlier;
    } else {
      parents = yield tx.objectStore('parents').getAll();
      children = yield tx.objectStore('children').getAll();
    }
    for (const record of [...parents, ...children]) validateMetadata(record);
    if (children.some(row => !parents.some(p => p.id === row.parentId))) throw new ContractError('integrity', 'Invalid fixture parent reference.');
    if (version >= 2 && !tx.objectStore('children').indexNames.contains('byParent')) throw new ContractError('integrity', 'Missing fixture index.');
  } };
}
const connections = new Map();
const notices = [];
async function open(name, version, approval, mode) {
  const db = await openContract(indexedDB, name, schema(version, mode), { approval, onVersionChange: v => notices.push(v) });
  connections.set(name, db);
  return db.version;
}
function close(name) { connections.get(name)?.close(); connections.delete(name); }
function raw(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { connections.set(name, req.result); resolve(req.result.version); };
  });
}
async function seed(name) {
  await open(name, 1);
  const db = connections.get(name);
  await insertNew(db, 'parents', parent);
  await insertNew(db, 'children', child);
}
async function snapshot(name) {
  const db = connections.get(name);
  const tx = db.transaction(['parents', 'children', 'meta']);
  return new Promise((resolve, reject) => {
    const p = tx.objectStore('parents').getAll(), c = tx.objectStore('children').getAll(), m = tx.objectStore('meta').getAll();
    tx.oncomplete = () => resolve({ version: db.version, parents: p.result, children: c.result, meta: m.result });
    tx.onabort = () => reject(tx.error);
  });
}
async function result(fn) { try { return { ok: true, value: await fn() }; } catch (e) { return { ok: false, code: e.code ?? e.name }; } }
window.contractTest = {
  inspect: name => inspectDatabase(indexedDB, name), seed, open, close, raw, snapshot, notices,
  tryOpen: (...args) => result(() => open(...args)),
  invalidateFixture: name => new Promise((resolve, reject) => {
    const tx = connections.get(name).transaction('children', 'readwrite');
    tx.objectStore('children').put({ ...child, parentId: 'missing' });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  }),
  duplicate: name => result(() => insertNew(connections.get(name), 'parents', parent)),
  change: (name, revision, label) => result(() => guardedChange(connections.get(name), 'parents', parent.id, revision,
    row => label === null ? null : ({ ...row, id: 'attempted overwrite', createdAt: 'invalid', label }),
    { now: () => new Date('2026-01-02T00:00:00.000Z') })),
  cancelled: name => { const controller = new AbortController(); controller.abort(); return result(() => openContract(indexedDB, name, schema(2), { approval: { from: 1, to: 2 }, signal: controller.signal })); },
  cancelDuringUpgrade: name => result(async () => {
    const controller = new AbortController();
    const target = schema(2);
    target.steps[1] = { version: 2, *run(db, tx) {
      yield tx.objectStore('parents').clear();
      controller.abort();
    } };
    const db = await openContract(indexedDB, name, target, { approval: { from: 1, to: 2 }, signal: controller.signal });
    db.close();
  }),
  // Hold a probe at the observed old version; simulate intervening version change before versioned open.
  race: name => result(async () => {
    const wrapped = { open(dbName, version) {
      if (version === undefined) return indexedDB.open(dbName);
      // Queue an independently authorized upgrade before the stale request.
      const other = indexedDB.open(dbName, 2);
      other.onupgradeneeded = () => { other.transaction.objectStore('children').createIndex('byParent', 'parentId'); };
      other.onsuccess = () => other.result.close();
      return indexedDB.open(dbName, version);
    } };
    const db = await openContract(wrapped, name, schema(3), { approval: { from: 1, to: 3 } });
    db.close();
  }),
};
