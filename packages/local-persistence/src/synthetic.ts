/** Explicitly synthetic technical diagnostics; never used for real study data. */
import { ContractError } from '../../data-contract/src/record.ts';
import type { RecordMetadata } from '../../data-contract/src/record.ts';
import type { PersistenceConfig, Snapshot } from './persistence.ts';
export const SYNTHETIC_DB = 'study-hub-synthetic-diagnostics';
export interface Parent extends RecordMetadata { readonly label: string }
export interface Child extends RecordMetadata { readonly parentId: string; readonly label: string }
export interface SyntheticRecords { parents: Parent; children: Child }
export function validateSynthetic(snapshot: Snapshot<SyntheticRecords>): void {
  const parentIds = new Set(snapshot.parents.map(p => p.id));
  if (snapshot.parents.some(p => typeof p.label !== 'string') || snapshot.children.some(c => typeof c.label !== 'string' || !parentIds.has(c.parentId))) throw new ContractError('integrity', 'Invalid synthetic relationship.');
}
export function syntheticConfig(version: 1 | 2 = 2): PersistenceConfig<SyntheticRecords> {
  return { recordStores: ['parents', 'children'], validate: validateSynthetic, schema: {
    version, stores: ['parents', 'children'], steps: [
      { version: 1, *run(db) { db.createObjectStore('parents', { keyPath: 'id' }); db.createObjectStore('children', { keyPath: 'id' }); } },
      ...(version === 2 ? [{ version: 2, *run(_db: IDBDatabase, tx: IDBTransaction) { tx.objectStore('children').createIndex('byParent', 'parentId'); } }] : []),
    ], *validate(_db, tx) { if (version === 2 && !tx.objectStore('children').indexNames.contains('byParent')) throw new ContractError('integrity', 'Missing synthetic index.'); },
  } };
}
