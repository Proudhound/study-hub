import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMetadata, reviseMetadata, assertRevision, validateMetadata, storageError } from '../packages/data-contract/src/record.ts';
const uuid = '11111111-2222-4333-8444-555555555555';
const clock = { uuid: () => uuid, now: () => new Date('2026-01-01T00:00:00.000Z') };
const later = { now: () => new Date('2026-01-02T00:00:00.000Z') };
test('AC-1 stable id, UTC creation and update timestamps, increasing revision', () => {
  const start = createMetadata(clock);
  assert.deepEqual(start, { id: uuid, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', revision: 1 });
  const updated = reviseMetadata(start, 1, later);
  assert.deepEqual(updated, { ...start, updatedAt: '2026-01-02T00:00:00.000Z', revision: 2 });
  assert.equal(start.revision, 1);
  assert.equal(reviseMetadata(updated, 2, clock).revision, 3, 'clock rollback cannot choose a revision');
});
test('invalid metadata, stale revision, missing record and overflow are rejected', () => {
  const start = createMetadata(clock);
  for (const bad of [null, { ...start, id: 'bad' }, { ...start, revision: 0 }, { ...start, revision: 1.5 }, { ...start, createdAt: '2026-01-01' }]) {
    assert.throws(() => validateMetadata(bad), { code: 'integrity' });
  }
  assert.throws(() => reviseMetadata(start, 2, later), { code: 'conflict' });
  assert.throws(() => assertRevision(undefined, 1), { code: 'missing-record' });
  assert.throws(() => reviseMetadata({ ...start, revision: Number.MAX_SAFE_INTEGER }, Number.MAX_SAFE_INTEGER), { code: 'integrity' });
});
test('storage errors preserve classification without logging private payloads', () => {
  assert.equal(storageError(new DOMException('', 'QuotaExceededError')).code, 'quota');
  assert.equal(storageError(new DOMException('', 'ConstraintError')).code, 'duplicate');
  assert.equal(storageError(new DOMException('', 'VersionError')).code, 'version-changed');
  assert.equal(storageError(new DOMException('', 'SecurityError')).code, 'storage');
});
