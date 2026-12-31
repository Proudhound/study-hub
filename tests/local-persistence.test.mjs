import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestPersistence, persistenceMessage, inspectLocal } from '../packages/local-persistence/src/persistence.ts';
import { ContractError } from '../packages/data-contract/src/record.ts';
test('persistence result distinguishes granted, denied, unsupported and error', async () => {
  assert.equal(await requestPersistence({persist: async () => true}), 'granted');
  assert.equal(await requestPersistence({persist: async () => false}), 'denied');
  assert.equal(await requestPersistence({}), 'unsupported');
  assert.equal(await requestPersistence({persist: async () => { throw Error('private'); }}), 'error');
});
test('safe user messages never include native error payloads', () => {
  assert.match(persistenceMessage(new ContractError('quota', 'private')), /Speicherplatz/);
  assert.match(persistenceMessage(new ContractError('blocked', 'private')), /blockiert/);
  assert.doesNotMatch(persistenceMessage(new Error('private payload')), /private/);
});
test('unavailable factory errors fail closed', async () => {
  await assert.rejects(inspectLocal({factory:{open(){throw new DOMException('unavailable','SecurityError')}}}), {code:'storage'});
});
