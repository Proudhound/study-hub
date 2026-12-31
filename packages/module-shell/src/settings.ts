import { ContractError } from '../../data-contract/src/record.ts';
import type { RecordMetadata } from '../../data-contract/src/record.ts';
import { syntheticConfig, validateSynthetic } from '../../local-persistence/src/synthetic.ts';
import type { Parent, Child, SyntheticRecords } from '../../local-persistence/src/synthetic.ts';
import type { LocalPersistence, PersistenceConfig, Snapshot } from '../../local-persistence/src/persistence.ts';
import { canSwitch, DEMO_ID, effectiveEnabled } from './registry.ts';

export const MODULE_SCHEMA_VERSION = 3;
export interface ModuleFlag extends RecordMetadata {
  readonly moduleId: string;
  readonly enabled: boolean;
}
export interface ModuleRecords extends SyntheticRecords { moduleFlags: ModuleFlag }
export interface ModuleState { readonly enabled: boolean; readonly flag: ModuleFlag | null }
type Database = Pick<LocalPersistence<ModuleRecords>, 'snapshot' | 'newRecord' | 'write'>;

function fail(message: string): never { throw new ContractError('integrity', message); }
export function validateModuleSnapshot(snapshot: Snapshot<ModuleRecords>): void {
  validateSynthetic(snapshot);
  const seen = new Set<string>();
  for (const row of snapshot.moduleFlags) {
    // Unknown but structurally valid settings are preserved, never interpreted as available features.
    if (typeof row.moduleId !== 'string' || !row.moduleId.trim() || typeof row.enabled !== 'boolean' || seen.has(row.moduleId)) fail('Invalid module flags.');
    seen.add(row.moduleId);
  }
}
export function moduleConfig(): PersistenceConfig<ModuleRecords> {
  const base = syntheticConfig(2).schema;
  return { recordStores: ['parents', 'children', 'moduleFlags'], validate: validateModuleSnapshot, schema: {
    version: MODULE_SCHEMA_VERSION, stores: [...base.stores, 'moduleFlags'], steps: [...base.steps, {
      version: MODULE_SCHEMA_VERSION,
      *run(db) {
        const flags = db.createObjectStore('moduleFlags', { keyPath: 'id' });
        flags.createIndex('byModule', 'moduleId', { unique: true });
      },
    }],
    *validate(db, tx) {
      yield* base.validate(db, tx);
      const store = tx.objectStore('moduleFlags');
      if (!store.indexNames.contains('byModule')) fail('Missing module flag index.');
      const index = store.index('byModule');
      if (index.keyPath !== 'moduleId' || !index.unique || index.multiEntry) fail('Invalid module flag index.');
    },
  } };
}
function state(snapshot: Snapshot<ModuleRecords>): ModuleState {
  return { enabled: effectiveEnabled(DEMO_ID, snapshot.moduleFlags), flag: snapshot.moduleFlags.find(row => row.moduleId === DEMO_ID) ?? null };
}
export async function readModuleState(db: Database): Promise<ModuleState> {
  return state(await db.snapshot());
}
/** Only the implemented optional module may be changed. No delete, replay or automatic conflict retry. */
export async function setModuleEnabled(db: Database, id: string, enabled: boolean, expected: ModuleFlag | null): Promise<ModuleState> {
  if (!canSwitch(id) || typeof enabled !== 'boolean') fail('Module is not switchable.');
  const current = state(await db.snapshot()).flag;
  if (expected ? expected.moduleId !== id || !current || expected.id !== current.id || expected.revision !== current.revision : current !== null) {
    throw new ContractError('conflict', 'Module state changed; reload explicitly.');
  }
  if (current?.enabled === enabled || (!current && enabled)) return { enabled, flag: current };
  const mutation = current
    ? { kind: 'update' as const, store: 'moduleFlags' as const, id: current.id, expectedRevision: current.revision, record: { ...current, enabled } }
    : { kind: 'add' as const, store: 'moduleFlags' as const, record: db.newRecord('moduleFlags', { moduleId: id, enabled }) };
  const [record] = await db.write([mutation]);
  if (!record || !('moduleId' in record) || record.moduleId !== id || record.enabled !== enabled) fail('Unexpected module write result.');
  return { enabled, flag: record };
}
export interface DemoData { readonly parents: readonly Parent[]; readonly children: readonly Child[] }
/** Fresh, validated, consistent readonly snapshot: do not expose optional data through an inactive action. */
export async function readOptionalDemo(db: Database): Promise<DemoData> {
  const snapshot = await db.snapshot();
  if (!state(snapshot).enabled) throw new ContractError('conflict', 'Optional module inactive; reload settings.');
  return { parents: snapshot.parents, children: snapshot.children };
}
