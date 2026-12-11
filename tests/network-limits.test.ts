import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_NETWORK_LIMITS,
  networkLimitError,
  normalizeNetworkLimits,
  validateNetworkLimits,
} from '../src/networkLimits.ts';

test('network limits preserve current defaults for existing stores', () => {
  assert.deepEqual(normalizeNetworkLimits(undefined), DEFAULT_NETWORK_LIMITS);
  assert.deepEqual(DEFAULT_NETWORK_LIMITS.vendeur, { distributeurs: 20, revendeurs: 50 });
  assert.deepEqual(DEFAULT_NETWORK_LIMITS.distributeurVendeur, { distributeurs: 0, revendeurs: 10 });
  assert.deepEqual(DEFAULT_NETWORK_LIMITS.distributeurAdmin, { distributeurs: 5, revendeurs: 10 });
  assert.deepEqual(DEFAULT_NETWORK_LIMITS.sousDistributeur, { distributeurs: 0, revendeurs: 10 });
});

test('network limit updates require every value to be an integer from 0 to 10,000', () => {
  assert.deepEqual(validateNetworkLimits(DEFAULT_NETWORK_LIMITS), DEFAULT_NETWORK_LIMITS);
  assert.equal(validateNetworkLimits({ ...DEFAULT_NETWORK_LIMITS, vendeur: { distributeurs: 1.5, revendeurs: 2 } }), null);
  assert.equal(validateNetworkLimits({ ...DEFAULT_NETWORK_LIMITS, vendeur: { distributeurs: -1, revendeurs: 2 } }), null);
  assert.equal(validateNetworkLimits({ ...DEFAULT_NETWORK_LIMITS, vendeur: { distributeurs: 10001, revendeurs: 2 } }), null);
  assert.equal(
    validateNetworkLimits({ ...DEFAULT_NETWORK_LIMITS, sousDistributeur: { distributeurs: 1, revendeurs: 2 } }),
    null
  );
});

test('new reseller and distributor creation use the configured caps without deleting existing members', () => {
  const limits = { distributeurs: 2, revendeurs: 3 };
  assert.equal(networkLimitError(limits, { distributeurs: 1, revendeurs: 0 }, true, true), null);
  assert.match(networkLimitError(limits, { distributeurs: 2, revendeurs: 0 }, true, true) || '', /2 distributeurs/);
  assert.equal(networkLimitError(limits, { distributeurs: 0, revendeurs: 2 }, false, true), null);
  assert.match(networkLimitError(limits, { distributeurs: 0, revendeurs: 3 }, false, true) || '', /3 revendeurs/);
  assert.match(
    networkLimitError({ distributeurs: 0, revendeurs: 10 }, { distributeurs: 0, revendeurs: 0 }, true, false) || '',
    /sous-distributeur/
  );
});
