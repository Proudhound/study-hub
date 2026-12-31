import { assertRevision, ContractError, createMetadata, reviseMetadata, storageError, validateMetadata } from '../../data-contract/src/record.ts';
import type { RecordClock, RecordMetadata } from '../../data-contract/src/record.ts';
import { DATABASE_NAME, inspectDatabase, openContract } from '../../data-contract/src/schema.ts';
import type { OpenOptions, SchemaContract } from '../../data-contract/src/schema.ts';

export type RecordMap<M> = { [K in keyof M]: RecordMetadata };
type Store<M> = Extract<keyof M, string>;
export type Snapshot<M> = { readonly [K in keyof M]: readonly M[K][] };
export type Mutation<M extends RecordMap<M>> = { [K in Store<M>]:
  | { kind: 'add'; store: K; record: M[K] }
  | { kind: 'update'; store: K; id: string; expectedRevision: number; record: M[K] }
  | { kind: 'delete'; store: K; id: string; expectedRevision: number }
}[Store<M>];
export interface PersistenceConfig<M extends RecordMap<M>> {
  readonly schema: SchemaContract;
  readonly recordStores: readonly Store<M>[];
  /** Trusted synchronous validation over all participating record stores, before commit. */
  readonly validate: (snapshot: Snapshot<M>) => void;
  readonly clock?: RecordClock;
}
export interface PersistenceOptions extends OpenOptions { readonly name?: string; readonly factory?: IDBFactory }
function integrity(message: string): ContractError { return new ContractError('integrity', message); }
function factoryFor(factory?: IDBFactory): IDBFactory {
  try { const available = factory ?? globalThis.indexedDB; if (!available) throw new Error('Unavailable'); return available; }
  catch (error) { throw storageError(error); }
}
export async function inspectLocal(options: Pick<PersistenceOptions, 'name' | 'factory' | 'signal'> = {}) {
  return inspectDatabase(factoryFor(options.factory), options.name ?? DATABASE_NAME, options.signal);
}
export async function openLocal<M extends RecordMap<M>>(config: PersistenceConfig<M>, options: PersistenceOptions = {}): Promise<LocalPersistence<M>> {
  const stores = [...config.recordStores];
  if (!stores.length || new Set(stores).size !== stores.length || stores.some(s => !config.schema.stores.includes(s))) throw integrity('Invalid record store contract.');
  let connection: LocalPersistence<M> | undefined;
  let changed = false;
  const validate = config.validate;
  const base = config.schema;
  const schema: SchemaContract = { ...base, *validate(db, tx) {
    yield* base.validate(db, tx);
    const snapshot = Object.create(null) as { [K in keyof M]: M[K][] };
    for (const name of stores) {
      const store = tx.objectStore(name);
      if (store.keyPath !== 'id' || store.autoIncrement) throw integrity('Record store requires stable id keys.');
      const rows = yield store.getAll();
      if (!Array.isArray(rows)) throw integrity('Invalid record store result.');
      for (const row of rows) validateMetadata(row);
      snapshot[name] = rows;
    }
    if (validate(snapshot) !== undefined) throw integrity('Validation must be synchronous and return void.');
  } };
  const db = await openContract(factoryFor(options.factory), options.name ?? DATABASE_NAME, schema, {
    approval: options.approval, signal: options.signal,
    onVersionChange: version => { changed = true; connection?.invalidate(); options.onVersionChange?.(version); },
  });
  if (changed) { db.close(); throw new ContractError('version-changed', 'Connection version changed.'); }
  try {
    connection = new LocalPersistence(db, stores, validate, config.clock);
    if (changed) throw new ContractError('version-changed', 'Connection version changed.');
    return connection;
  } catch (error) { db.close(); throw storageError(error); }
}
/** Local-only typed CRUD. No raw database handle or user-provided async transaction callbacks. */
export class LocalPersistence<M extends RecordMap<M>> {
  #db: IDBDatabase;
  #stores: readonly Store<M>[];
  #validate: (snapshot: Snapshot<M>) => void;
  #clock?: RecordClock;
  #closed: 'storage' | 'version-changed' | undefined;
  constructor(db: IDBDatabase, stores: readonly Store<M>[], validate: (snapshot: Snapshot<M>) => void, clock?: RecordClock) {
    this.#db = db; this.#stores = [...stores]; this.#validate = validate; this.#clock = clock;
    db.addEventListener('close', () => { this.#closed ??= 'storage'; });
  }
  get version(): number { return this.#db.version; }
  invalidate(): void { this.#closed = 'version-changed'; this.#db.close(); }
  close(): void { this.#closed ??= 'storage'; this.#db.close(); }
  #store(name: Store<M>): void { if (!this.#stores.includes(name)) throw integrity('Unknown record store.'); }
  #transaction<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction, done: (value: T) => void, fail: (error: unknown) => void) => void): Promise<T> {
    return new Promise((resolve, reject) => {
      if (this.#closed) { reject(new ContractError(this.#closed, 'Local connection closed; reopen explicitly.')); return; }
      let tx: IDBTransaction;
      try { tx = this.#db.transaction([...this.#stores], mode); } catch (error) { reject(storageError(error)); return; }
      let failure: unknown, output: T, finished = false;
      const fail = (error: unknown) => { failure ??= error; try { tx.abort(); } catch { /* transaction already ending */ } };
      tx.onabort = () => reject(storageError(failure ?? tx.error));
      tx.oncomplete = () => {
        if (failure || !finished) reject(storageError(failure ?? integrity('Transaction did not finish.')));
        else resolve(output);
      };
      try { work(tx, value => { output = value; finished = true; }, fail); } catch (error) { fail(error); }
    });
  }
  #listen<T>(request: IDBRequest<T>, next: (value: T) => void, fail: (error: unknown) => void): void {
    // Requests are issued one at a time; native request errors abort the transaction.
    request.onsuccess = () => { try { next(request.result); } catch (error) { fail(error); } };
  }
  #record<K extends Store<M>>(value: unknown, id?: string): M[K] {
    validateMetadata(value);
    if (id !== undefined && value.id !== id) throw integrity('Record identity mismatch.');
    return value as M[K];
  }
  #snapshot(tx: IDBTransaction, done: (snapshot: Snapshot<M>) => void, fail: (error: unknown) => void): void {
    const result = Object.create(null) as { [K in keyof M]: M[K][] };
    const step = (i: number) => {
      if (i === this.#stores.length) {
        // Promise-returning or otherwise non-void validators cannot silently pass.
        if (this.#validate(result) !== undefined) throw integrity('Validation must be synchronous and return void.');
        done(result); return;
      }
      const name = this.#stores[i];
      this.#listen(tx.objectStore(name).getAll(), rows => { result[name] = rows.map(row => this.#record(row)); step(i + 1); }, fail);
    };
    step(0);
  }
  /** Validated consistent local read across participating stores; no raw transaction exposed. */
  snapshot(): Promise<Snapshot<M>> { return this.#transaction('readonly', (tx, done, fail) => this.#snapshot(tx, done, fail)); }
  verify(): Promise<void> { return this.#transaction('readonly', (tx, done, fail) => this.#snapshot(tx, () => done(undefined), fail)); }
  read<K extends Store<M>>(store: K, id: string): Promise<M[K] | undefined> {
    return this.#transaction('readonly', (tx, done, fail) => { this.#store(store); this.#listen(tx.objectStore(store).get(id), row => done(row === undefined ? undefined : this.#record<K>(row, id)), fail); });
  }
  list<K extends Store<M>>(store: K): Promise<readonly M[K][]> {
    return this.#transaction('readonly', (tx, done, fail) => { this.#store(store); this.#listen(tx.objectStore(store).getAll(), rows => done(rows.map(row => this.#record<K>(row))), fail); });
  }
  newRecord<K extends Store<M>>(store: K, fields: Omit<M[K], keyof RecordMetadata>): M[K] {
    this.#store(store);
    return { ...fields, ...createMetadata(this.#clock) } as M[K];
  }
  /** A declarative atomic batch, with final integrity check across registered record stores. */
  async write(commands: readonly Mutation<M>[]): Promise<readonly (M[Store<M>] | null)[]> {
    let batch: Mutation<M>[];
    try { batch = structuredClone([...commands]); } catch (error) { throw storageError(error); }
    return this.#transaction('readwrite', (tx, done, fail) => {
      const output: (M[Store<M>] | null)[] = [];
      const step = (i: number) => {
        if (i === batch.length) { this.#snapshot(tx, () => done(output), fail); return; }
        const command = batch[i]; this.#store(command.store);
        const store = tx.objectStore(command.store);
        const next = (value: M[Store<M>] | null) => { output.push(value); step(i + 1); };
        if (command.kind === 'add') {
          const record = this.#record(command.record);
          if (record.revision !== 1 || record.createdAt !== record.updatedAt) throw integrity('Invalid new record metadata.');
          this.#listen(store.add(record), () => next(record), fail); return;
        }
        if (command.kind !== 'update' && command.kind !== 'delete') throw integrity('Unknown mutation.');
        this.#listen(store.get(command.id), row => {
          assertRevision(row, command.expectedRevision);
          const current = this.#record(row, command.id);
          if (command.kind === 'delete') { this.#listen(store.delete(command.id), () => next(null), fail); return; }
          if (!command.record || typeof command.record !== 'object' || command.record.id !== command.id) throw integrity('Update identity mismatch.');
          const record = this.#record({ ...command.record, ...reviseMetadata(current, command.expectedRevision, this.#clock) }, command.id);
          this.#listen(store.put(record), () => next(record), fail);
        }, fail);
      };
      step(0);
    });
  }
}

export type PersistenceResult = 'granted' | 'denied' | 'unsupported' | 'error';
export async function requestPersistence(manager?: Pick<StorageManager, 'persist'>): Promise<PersistenceResult> {
  try {
    const storage = manager ?? globalThis.navigator?.storage;
    if (!storage || typeof storage.persist !== 'function') return 'unsupported';
    return await storage.persist() ? 'granted' : 'denied';
  } catch { return 'error'; }
}
export const persistenceMessages = {
  identity: 'Ungültige Datensatzidentität.', conflict: 'Der Datensatz wurde geändert. Bitte neu laden.', 'missing-record': 'Datensatz nicht gefunden.', duplicate: 'Datensatz-ID ist bereits vorhanden.', integrity: 'Integritätsprüfung fehlgeschlagen. Keine Änderung bestätigt.', 'consent-required': 'Die Migration benötigt eine gesonderte Bestätigung.', 'version-changed': 'Datenbankversion geändert. Bitte neu prüfen.', 'future-version': 'Datenbank benötigt eine neuere App-Version.', blocked: 'Datenbank blockiert. Weitere Tabs schließen und erneut prüfen.', cancelled: 'Vorgang abgebrochen. Bitte bei Bedarf erneut prüfen.', storage: 'Lokaler Speicher nicht verfügbar oder Vorgang fehlgeschlagen.', quota: 'Lokaler Speicherplatz reicht nicht aus.',
} as const;
export function persistenceMessage(error: unknown): string { return persistenceMessages[storageError(error).code]; }
