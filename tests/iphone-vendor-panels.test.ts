import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import {
  createIphoneNpvModule,
  getPanelIsolationKey,
  getVendorPanelOwnerLogin,
  isApiPartnerLogin,
  type IphonePanelConfig,
  type PortalResellerSummary,
} from '../src/components/iphone/iphoneNpvModule.ts';

const accounts: PortalResellerSummary[] = [
  { login: 'vendor-one', name: 'Vendor One', enabled: true, account_kind: 'api_partner' },
  { login: 'direct-reseller', name: 'Direct reseller', enabled: true, account_kind: 'reseller', owner: 'vendor-one' },
  { login: 'distributor', name: 'Distributor', enabled: true, account_kind: 'distributor', owner: 'vendor-one' },
  { login: 'nested-reseller', name: 'Nested reseller', enabled: true, account_kind: 'reseller', owner: 'vendor-one' },
  { login: 'vendor-two-reseller', name: 'Other vendor reseller', enabled: true, account_kind: 'reseller', owner: 'vendor-two' },
  { login: 'ordinary-reseller', name: 'Ordinary reseller', enabled: true, account_kind: 'reseller' },
];

test('only an API partner can be granted a vendor-owned panel', () => {
  assert.equal(isApiPartnerLogin('VENDOR-ONE', accounts), true);
  assert.equal(isApiPartnerLogin('direct-reseller', accounts), false);
  assert.equal(isApiPartnerLogin('ordinary-reseller', accounts), false);
});

test('client accounts resolve only to their actual vendor owner', () => {
  assert.equal(getVendorPanelOwnerLogin('vendor-one', accounts), 'vendor-one');
  assert.equal(getVendorPanelOwnerLogin('direct-reseller', accounts), 'vendor-one');
  assert.equal(getVendorPanelOwnerLogin('nested-reseller', accounts), 'vendor-one');
  assert.equal(getVendorPanelOwnerLogin('vendor-two-reseller', accounts), null);
  assert.equal(getVendorPanelOwnerLogin('ordinary-reseller', accounts), null);
});

test('panel cache keys isolate credentials without exposing them', () => {
  const config: IphonePanelConfig = {
    panel_url: 'https://panel.example.test',
    panel_username: 'api-user',
    panel_password: 'secret-one',
    panel_token: '',
    default_panel_method: 'SSH WS',
    refund_policy: 'remaining',
    updated_at: 1,
  };
  const firstKey = getPanelIsolationKey(config);
  const secondKey = getPanelIsolationKey({ ...config, panel_password: 'secret-two' });

  assert.notEqual(firstKey, secondKey);
  assert.equal(firstKey.includes(config.panel_password), false);
  assert.match(firstKey, /^[a-f0-9]{64}$/);
});

test('only admin-enabled API partners can configure their own HTTPS panel', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iphone-vendor-panel-'));
  fs.writeFileSync(
    path.join(dataDir, 'iphone-npv-store.json'),
    JSON.stringify({
      version: 2,
      resellers: {
        'vendor-one': {
          login: 'vendor-one',
          enabled: true,
          credited_gb: 10,
          allocated_gb: 0,
          note: '',
          created_at: 1,
          updated_at: 1,
        },
      },
      clients: {
        existing: {
          id: 'existing',
          reseller_login: 'vendor-one',
          panel_owner_login: 'vendor-one',
        },
      },
    })
  );
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const admin = req.header('x-test-role') === 'admin';
    (req as express.Request & { session?: unknown }).session = admin
      ? { login: 'root', role: 'admin', isSuperAdmin: true }
      : { login: 'vendor-one', role: 'vendor' };
    next();
  });
  app.use(
    '/api/iphone',
    createIphoneNpvModule({
      dataDir,
      requireAuth: (_req, _res, next) => next(),
      listPortalResellers: () => accounts,
    }).router
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  const address = server.address() as AddressInfo;
  const request = (url: string, role: 'admin' | 'vendor', init?: RequestInit) =>
    fetch(`http://127.0.0.1:${address.port}/api/iphone${url}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', 'x-test-role': role },
    });

  const blocked = await request('/reseller/panel', 'vendor');
  assert.equal(blocked.status, 403);

  const vendorCannotEnable = await request('/admin/resellers/vendor-one/vendor-panel', 'vendor', {
    method: 'PUT',
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(vendorCannotEnable.status, 403);

  const enabled = await request('/admin/resellers/vendor-one/vendor-panel', 'admin', {
    method: 'PUT',
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(enabled.status, 200);

  const insecure = await request('/reseller/panel', 'vendor', {
    method: 'PUT',
    body: JSON.stringify({ panel_url: 'http://panel.example.test', panel_username: 'api-user', panel_password: 'secret' }),
  });
  assert.equal(insecure.status, 400);

  const saved = await request('/reseller/panel', 'vendor', {
    method: 'PUT',
    body: JSON.stringify({
      panel_url: 'https://panel.example.test',
      panel_username: 'api-user',
      panel_password: 'secret',
    }),
  });
  assert.equal(saved.status, 200);
  const savedBody = await saved.json();
  assert.equal(savedBody.panel.has_password, true);
  assert.equal(JSON.stringify(savedBody).includes('secret'), false);

  const disabled = await request('/admin/resellers/vendor-one/vendor-panel', 'admin', {
    method: 'PUT',
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(disabled.status, 200);
  const disabledPanel = await request('/reseller/panel', 'vendor');
  assert.equal(disabledPanel.status, 403);
  assert.equal((await disabledPanel.json()).code, 'vendor_panel_disabled');
});
