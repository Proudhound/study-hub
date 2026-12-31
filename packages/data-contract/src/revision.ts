import { assertRevision, ContractError, reviseMetadata, storageError, validateMetadata } from './record.ts';
import type { RecordClock, RecordMetadata } from './record.ts';

/** Narrow contract proof: one store + revision guard; no repository/feature CRUD API. */
export function guardedChange<T extends RecordMetadata>(db: IDBDatabase, storeName: string, id: string, expected: number, change: (current: Readonly<T>) => T | null, clock?: Pick<RecordClock, 'now'>): Promise<T | null> {
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try { tx = db.transaction(storeName, 'readwrite'); } catch (error) { reject(storageError(error)); return; }
    let result: T | null = null;
    let failure: unknown;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(storageError(failure ?? tx.error));
    try {
      const store = tx.objectStore(storeName);
      if (store.keyPath !== 'id' || store.autoIncrement) throw new ContractError('integrity', 'Record store must use stable id keys.');
      const read = store.get(id);
      read.onsuccess = () => {
        try {
          const current: unknown = read.result;
          assertRevision(current, expected);
          if (current.id !== id) throw new ContractError('integrity', 'Record key mismatch.');
          // Capture immutable metadata before calling application code.
          const next = reviseMetadata(current, expected, clock);
          const proposed = change(current as T);
          if (proposed === null) store.delete(id);
          else {
            if (!proposed || typeof proposed !== 'object' || 'then' in proposed) throw new ContractError('integrity', 'Change must return a synchronous record or null.');
            result = { ...proposed, ...next };
            validateMetadata(result);
            store.put(result);
          }
        } catch (error) { failure = error; tx.abort(); }
      };
    } catch (error) { failure = error; tx.abort(); }
  });
}

/** Duplicate keys fail atomically (add, never put). Used only for contract tests for now. */
export function insertNew(db: IDBDatabase, storeName: string, record: RecordMetadata): Promise<void> {
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      validateMetadata(record);
      if (record.revision !== 1 || record.createdAt !== record.updatedAt) throw new ContractError('integrity', 'Invalid initial metadata.');
      tx = db.transaction(storeName, 'readwrite');
    } catch (error) { reject(storageError(error)); return; }
    let failure: unknown;
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(storageError(failure ?? tx.error));
    try {
      const store = tx.objectStore(storeName);
      if (store.keyPath !== 'id' || store.autoIncrement) throw new ContractError('integrity', 'Record store must use stable id keys.');
      store.add(record);
    } catch (error) { failure = error; tx.abort(); }
  });
}
