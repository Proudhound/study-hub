/** ADR-002: technical metadata, not a feature model or sync protocol. */
export interface RecordMetadata {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly revision: number;
}
export interface RecordClock {
  uuid(): string;
  now(): Date;
}
const systemClock: RecordClock = { uuid: () => crypto.randomUUID(), now: () => new Date() };
export type ContractErrorCode = 'identity' | 'conflict' | 'missing-record' | 'duplicate' | 'integrity' | 'consent-required' | 'version-changed' | 'future-version' | 'blocked' | 'cancelled' | 'storage' | 'quota';
export class ContractError extends Error {
  constructor(code: ContractErrorCode, message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'ContractError';
    this.code = code;
  }
  readonly code: ContractErrorCode;
}
export function storageError(error: unknown): ContractError {
  if (error instanceof ContractError) return error;
  const name = error instanceof Error ? error.name : '';
  return new ContractError(name === 'QuotaExceededError' ? 'quota' : name === 'ConstraintError' ? 'duplicate' : name === 'VersionError' ? 'version-changed' : 'storage', 'Local database operation failed.', error);
}
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function utc(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}
export function validateMetadata(value: unknown): asserts value is RecordMetadata {
  const r = value as Partial<RecordMetadata> | null;
  if (!r || typeof r.id !== 'string' || !uuidV4.test(r.id) || !utc(r.createdAt) || !utc(r.updatedAt) || !Number.isSafeInteger(r.revision) || r.revision! < 1) {
    throw new ContractError('integrity', 'Invalid record metadata.');
  }
}
export function createMetadata(clock: RecordClock = systemClock): RecordMetadata {
  const now = clock.now().toISOString();
  const record = { id: clock.uuid(), createdAt: now, updatedAt: now, revision: 1 };
  validateMetadata(record);
  return record;
}
export function assertRevision(record: unknown, expected: number): asserts record is RecordMetadata {
  if (record === undefined) throw new ContractError('missing-record', 'Record does not exist.');
  validateMetadata(record);
  if (!Number.isSafeInteger(expected) || record.revision !== expected) throw new ContractError('conflict', 'Record has changed; reload before retrying.');
}
export function reviseMetadata(record: RecordMetadata, expected: number, clock: Pick<RecordClock, 'now'> = systemClock): RecordMetadata {
  assertRevision(record, expected);
  if (record.revision === Number.MAX_SAFE_INTEGER) throw new ContractError('integrity', 'Revision limit reached.');
  return { id: record.id, createdAt: record.createdAt, updatedAt: clock.now().toISOString(), revision: record.revision + 1 };
}
