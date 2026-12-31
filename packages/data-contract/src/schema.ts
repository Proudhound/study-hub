import { ContractError, storageError } from './record.ts';

export const DATABASE_NAME = 'study-hub';
export type UpgradeApproval = Readonly<{ from: number; to: number }>;
export type DatabaseState = { kind: 'missing' } | { kind: 'existing'; version: number };
/** Yield native requests of the active transaction (pending or already complete).
 * Callbacks must not commit/close or intercept transaction lifecycle events; the driver owns them.
 * No external awaits. */
export type TransactionSteps = Generator<IDBRequest, void, unknown>;
export interface SchemaStep {
  readonly version: number;
  run(db: IDBDatabase, tx: IDBTransaction): TransactionSteps;
}
export interface SchemaContract {
  readonly version: number;
  readonly steps: readonly SchemaStep[];
  readonly stores: readonly string[];
  validate(db: IDBDatabase, tx: IDBTransaction): TransactionSteps;
}
export interface OpenOptions {
  readonly approval?: UpgradeApproval;
  readonly signal?: AbortSignal;
  readonly onVersionChange?: (newVersion: number | null) => void;
}
function fail(code: ConstructorParameters<typeof ContractError>[0], message: string): ContractError { return new ContractError(code, message); }
function blocked(): ContractError { return fail('blocked', 'Database upgrade blocked: close other Study Hub tabs and retry with fresh confirmation.'); }
function cancelled(): ContractError { return fail('cancelled', 'Database opening cancelled before upgrade completion.'); }
function runSteps(generator: TransactionSteps, tx: IDBTransaction, done: () => void, reject: (error: unknown) => void, isStopped: () => boolean): void {
  // Read native attributes rather than trusting a request-shaped object.
  function native(request: IDBRequest, property: 'transaction' | 'readyState' | 'error' | 'result'): unknown {
    try { return Reflect.get(IDBRequest.prototype, property, request); }
    catch { throw fail('integrity', 'Migration must yield a native IndexedDB request.'); }
  }
  function completedResult(request: IDBRequest): unknown {
    if (native(request, 'readyState') !== 'done') throw fail('integrity', 'Migration request was not completed in order.');
    const error = native(request, 'error');
    if (error) throw error;
    return native(request, 'result');
  }
  function advance(value?: unknown): void {
    try {
      while (!isStopped()) {
        const next = generator.next(value);
        if (typeof next.done !== 'boolean') throw fail('integrity', 'Migration requires a synchronous generator.');
        if (next.done) { if (!isStopped()) done(); return; }
        if (isStopped()) return;
        const request = next.value;
        if (native(request, 'transaction') !== tx) throw fail('integrity', 'Migration request must belong to its transaction.');
        if (native(request, 'readyState') === 'done') {
          // Requests issued together may finish before the generator yields them.
          // No new success event will fire; consume the existing result immediately.
          value = completedResult(request);
          continue;
        }
        if (native(request, 'readyState') !== 'pending') throw fail('integrity', 'Invalid migration request state.');
        // A private read-only checkpoint queues after the yielded request. It keeps
        // the transaction active until we resume, without relying on or replacing
        // handlers on the yielded request. The key-bounded count does not read
        // record payloads or modify data/schema, including in readonly transactions.
        const storeName = tx.objectStoreNames.item(0);
        if (storeName === null) throw fail('integrity', 'No active store for the migration checkpoint.');
        const checkpoint = tx.objectStore(storeName).count(0);
        checkpoint.onsuccess = () => {
          if (isStopped()) return;
          try { advance(completedResult(request)); } catch (error) { reject(error); }
        };
        checkpoint.onerror = () => {
          if (isStopped()) return;
          // A native abort cancels the queued checkpoint with AbortError. The
          // transaction's abort handler owns settlement and exposes the original
          // cause (e.g. ConstraintError or QuotaExceededError), not this side effect.
          if (checkpoint.error?.name === 'AbortError') return;
          reject(checkpoint.error);
        };
        return;
      }
    } catch (error) { reject(error); }
  }
  advance();
}
function assertSchema(schema: SchemaContract): void {
  if (!Number.isSafeInteger(schema.version) || schema.version < 1 || schema.steps.length !== schema.version || schema.steps.some((step, i) => step.version !== i + 1) || !schema.stores.length || new Set(schema.stores).size !== schema.stores.length) throw fail('integrity', 'Invalid or incomplete schema migration path.');
}
function assertStores(db: IDBDatabase, schema: SchemaContract): void {
  if (db.objectStoreNames.length !== schema.stores.length || schema.stores.some(name => !db.objectStoreNames.contains(name))) throw fail('integrity', 'Unexpected schema stores.');
}
/** An unversioned open probes existence; abort the automatic creation of a missing database. */
export function inspectDatabase(factory: IDBFactory, name: string, signal?: AbortSignal): Promise<DatabaseState> {
  return new Promise((resolve, reject) => {
    let missing = false;
    let stopped = false;
    let request: IDBOpenDBRequest;
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    const onAbort = () => { stopped = true; cleanup(); reject(cancelled()); };
    if (signal?.aborted) { onAbort(); return; }
    try { request = factory.open(name); } catch (error) { reject(storageError(error)); return; }
    signal?.addEventListener('abort', onAbort, { once: true });
    request.onblocked = () => { stopped = true; cleanup(); reject(blocked()); };
    request.onupgradeneeded = event => {
      missing = !stopped && event.oldVersion === 0;
      request.transaction!.abort();
    };
    request.onerror = () => {
      cleanup();
      if (missing && request.error?.name === 'AbortError') resolve({ kind: 'missing' });
      else reject(storageError(request.error));
    };
    request.onsuccess = () => {
      const db = request.result;
      const version = db.version;
      db.close(); cleanup();
      if (!stopped) resolve({ kind: 'existing', version });
    };
  });
}
/** Explicit consent is supplied only after the user confirms the displayed from/to values. */
export async function openContract(factory: IDBFactory, name: string, schema: SchemaContract, options: OpenOptions = {}): Promise<IDBDatabase> {
  assertSchema(schema);
  // Copy the approval so later mutation cannot change the approved versions.
  const approval = options.approval && { ...options.approval };
  const state = await inspectDatabase(factory, name, options.signal);
  if (options.signal?.aborted) throw cancelled();
  const from = state.kind === 'missing' ? 0 : state.version;
  if (from > schema.version) throw fail('future-version', 'Database belongs to a newer app; reload a compatible version.');
  if (approval && (approval.from !== from || approval.to !== schema.version || from === 0 || from === schema.version)) throw fail('version-changed', 'Database version changed; inspect again before proceeding.');
  if (from > 0 && from < schema.version && !approval) throw fail('consent-required', `Explicit schema migration consent required (${from} → ${schema.version}).`);
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    let failure: unknown;
    let stopped = false;
    let upgrade: IDBTransaction | null = null;
    let performedUpgrade = false;
    let committedUpgrade = false;
    let validation: IDBTransaction | null = null;
    let connection: IDBDatabase | null = null;
    const cleanup = () => options.signal?.removeEventListener('abort', onAbort);
    const stop = (error: unknown) => {
      if (stopped) return;
      stopped = true; failure = error;
      for (const tx of [upgrade, validation]) { try { tx?.abort(); } catch { /* already finished */ } }
      connection?.close(); cleanup(); reject(storageError(error));
    };
    const onAbort = () => {
      if (committedUpgrade || stopped) return;
      if (upgrade) {
        // If commit already started, abort() cannot be honored; wait for its outcome.
        try { upgrade.abort(); } catch { return; }
        upgrade = null;
      }
      stop(cancelled());
    };
    try { request = factory.open(name, schema.version); } catch (error) { reject(storageError(error)); return; }
    options.signal?.addEventListener('abort', onAbort, { once: true });
    if (options.signal?.aborted) onAbort();
    request.onblocked = () => stop(blocked());
    request.onupgradeneeded = event => {
      upgrade = request.transaction!;
      const tx = upgrade;
      let upgradeValidated = false;
      tx.onabort = () => {
        upgrade = null;
        stop(tx.error ?? fail('integrity', 'Schema upgrade aborted.'));
      };
      tx.oncomplete = () => {
        upgrade = null; committedUpgrade = true; cleanup();
        // Defensive completion check: an unverified connection is never returned.
        if (!upgradeValidated) stop(fail('integrity', 'Upgrade validation did not complete.'));
      };
      if (stopped) { tx.abort(); return; }
      if (event.oldVersion !== from || event.newVersion !== schema.version || (from !== 0 && (!approval || from === schema.version))) {
        stop(fail('version-changed', 'Actual upgrade differs from the confirmed versions.')); return;
      }
      performedUpgrade = true;
      const db = request.result;
      function nextStep(index: number): void {
        if (stopped) return;
        try {
          if (index === schema.version) {
            assertStores(db, schema);
            runSteps(schema.validate(db, tx), tx, () => { upgradeValidated = true; }, stop, () => stopped);
          } else runSteps(schema.steps[index].run(db, tx), tx, () => nextStep(index + 1), stop, () => stopped);
        } catch (error) { stop(error); }
      }
      nextStep(from);
    };
    request.onerror = () => { cleanup(); if (!stopped) reject(storageError(failure ?? request.error)); };
    request.onsuccess = () => {
      const db = request.result;
      if (stopped) { db.close(); return; }
      connection = db;
      if (from !== schema.version && !performedUpgrade) { stop(fail('version-changed', 'Another connection changed the schema; inspect again.')); return; }
      let opened = false;
      db.onversionchange = event => {
        db.close();
        if (!opened) stop(fail('version-changed', 'Database changed while opening; retry.'));
        options.onVersionChange?.(event.newVersion);
      };
      try {
        assertStores(db, schema);
        validation = db.transaction([...schema.stores], 'readonly');
        const tx = validation;
        tx.onabort = () => stop(tx.error ?? fail('integrity', 'Schema validation aborted.'));
        let validated = false;
        tx.oncomplete = () => {
          validation = null;
          if (!validated) { stop(fail('integrity', 'Database validation did not complete.')); return; }
          if (!stopped) { opened = true; cleanup(); resolve(db); }
        };
        runSteps(schema.validate(db, tx), tx, () => { validated = true; }, stop, () => stopped);
      } catch (error) { stop(error); }
    };
  });
}
