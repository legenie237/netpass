import assert from 'node:assert/strict';
import test from 'node:test';
import { getDirectTeamMembers, type PortalResellerSummary } from '../src/components/iphone/iphoneNpvModule.ts';

const vendorTeam: PortalResellerSummary[] = [
  {
    login: 'ismael',
    name: 'Ismael',
    enabled: true,
    account_kind: 'api_partner',
  },
  {
    login: 'direct-distributor',
    name: 'Direct distributor',
    enabled: true,
    account_kind: 'distributor',
    owner: 'ismael',
    parent_login: 'ismael',
    parent_tenant_id: 'ismael',
  },
  {
    login: 'direct-reseller',
    name: 'Direct reseller',
    enabled: true,
    owner: 'ismael',
    parent_login: 'ismael',
    parent_tenant_id: 'ismael',
  },
  {
    login: 'nested-reseller',
    name: 'Nested reseller',
    enabled: true,
    owner: 'ismael',
    parent_login: 'direct-distributor',
    parent_tenant_id: 'direct-distributor',
  },
  {
    login: 'other-vendor-reseller',
    name: 'Other vendor reseller',
    enabled: true,
    owner: 'another-vendor',
    parent_login: 'ismael',
    parent_tenant_id: 'ismael',
  },
];

test('vendor sees existing direct team members but not descendants or another owner’s accounts', () => {
  const team = getDirectTeamMembers({ login: 'ISMAEL', role: 'vendor' }, vendorTeam);

  assert.deepEqual(team.map((member) => member.login), ['direct-distributor', 'direct-reseller']);
});

test('distributor continues to see only their direct children', () => {
  const team = getDirectTeamMembers({ login: 'direct-distributor', role: 'reseller' }, vendorTeam);

  assert.deepEqual(team.map((member) => member.login), ['nested-reseller']);
});

test('other roles cannot enumerate a team', () => {
  assert.deepEqual(getDirectTeamMembers({ login: 'ismael', role: 'customer' }, vendorTeam), []);
});
