import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_VERSION,
  ERROR_CODES,
  createNativeError,
  serializeNativeError,
  TargetSchema,
  AddressSchema,
  WorkDocumentSchema,
  EditRequestSchema,
  assertPortContract,
} from '../src/contracts/index.mjs';
import { createNativeFixtureRoot, createMockDshServices } from './native/fixtures/native-fixtures.mjs';

test('P0 contracts: schema validation and error sanitization', () => {
  assert.equal(CONTRACT_VERSION, '1.2.0');

  const target = TargetSchema.parse({ projectId: 'proj-1', workId: 'work-a', branchId: 'main' });
  assert.equal(target.branchId, 'main');

  const rootAddr = AddressSchema.parse({ kind: 'root', sessionId: 'sess-1' });
  assert.equal(rootAddr.kind, 'root');

  const childAddr = AddressSchema.parse({
    kind: 'child',
    rootSessionId: 'sess-1',
    parentSessionId: 'sess-1',
    childSessionId: 'sess-2',
    mode: 'spawn',
  });
  assert.equal(childAddr.kind, 'child');

  const doc = WorkDocumentSchema.parse({ workId: 'work-a', title: 'Test' });
  assert.equal(doc.stage.ticksPerSecond, 240000);

  const req = EditRequestSchema.parse({
    opId: 'op-1',
    target,
    baseRevision: 'rev-1',
    ops: [{ type: 'setTrackLock', trackId: 'v1', locked: true }],
  });
  assert.equal(req.ops.length, 1);

  const err = createNativeError({
    code: ERROR_CODES.ACCESS_DENIED,
    message: 'Denied',
    details: { cookie: 'secret-cookie', token: 'secret-token', stack: 'hidden', info: 'safe' },
  });
  const serialized = serializeNativeError(err);
  assert.equal(serialized.ok, false);
  assert.equal(serialized.error.code, 'ACCESS_DENIED');
  assert.equal(serialized.error.details.cookie, undefined);
  assert.equal(serialized.error.details.token, undefined);
  assert.equal(serialized.error.details.stack, undefined);
  assert.equal(serialized.error.details.info, 'safe');

  assert.throws(() => assertPortContract('ProjectPort', { list: () => {} }), /missing required methods/i);
});

test('P0 fixtures: isolated P/Q projects and mock DSH services', () => {
  const fx = createNativeFixtureRoot();
  try {
    assert.notEqual(fx.projectPDir, fx.projectQDir);
    const services = createMockDshServices();
    assert.equal(services.duplicateEvents.length, 3);
    assert.equal(services.modelController.catalog().length, 2);
  } finally {
    fx.cleanup();
  }
});
