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
  return { version, steps, stores: ['meta', 'parents', 'children'], *validate(db, tx) {
    const parents = yield tx.objectStore('parents').getAll();
    const children = yield tx.objectStore('children').getAll();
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
