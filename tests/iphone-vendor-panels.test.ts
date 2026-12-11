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
  const disabledClientAction = await request('/reseller/clients/existing/toggle', 'vendor', { method: 'POST' });
  assert.equal(disabledClientAction.status, 403);
  assert.equal((await disabledClientAction.json()).code, 'vendor_panel_disabled');
});

test('admin deletion uses the client vendor panel and recovers its unused GB for its owner', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iphone-vendor-recovery-'));
  const storePath = path.join(dataDir, 'iphone-npv-store.json');
  fs.writeFileSync(
    storePath,
    JSON.stringify({
      version: 2,
      panel: {
        panel_url: 'https://integrated.example.test',
        panel_token: 'integrated-token',
        refund_policy: 'none',
      },
      vendor_panels: {
        'vendor-one': {
          enabled: true,
          panel: {
            panel_url: 'https://vendor.example.test',
            panel_token: 'vendor-token',
            refund_policy: 'none',
          },
        },
      },
      resellers: {
        'direct-reseller': {
          login: 'direct-reseller',
          enabled: true,
          credited_gb: 20,
          allocated_gb: 10,
          created_at: 1,
          updated_at: 1,
        },
      },
      clients: {
        client1: {
          id: 'client1',
          reseller_login: 'direct-reseller',
          panel_owner_login: 'vendor-one',
          remote_id: 'remote-client1',
          username: 'customer-one',
          display_name: 'Customer One',
          quota_gb: 10,
          last_used_bytes: 0,
        },
      },
    })
  );
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as express.Request & { session?: unknown }).session = {
      login: 'root',
      role: 'admin',
      isSuperAdmin: true,
    };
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
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url === 'https://vendor.example.test/api/ssh/accounts') {
      return new Response(JSON.stringify([{ id: 'remote-client1', username: 'customer-one', trafficUsedBytes: 4 * 1024 ** 3 }]), {
        status: 200,
      });
    }
    if (url === 'https://vendor.example.test/api/ssh/accounts/remote-client1') {
      assert.equal(init?.method, 'DELETE');
      return new Response('{}', { status: 200 });
    }
    throw new Error(`Unexpected panel request: ${url}`);
  }) as typeof fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const address = server.address() as AddressInfo;
  const response = await originalFetch(`http://127.0.0.1:${address.port}/api/iphone/reseller/clients/client1`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, refunded_gb: 6 });
  assert.equal(requestedUrls.every((url) => url.startsWith('https://vendor.example.test/')), true);
  const updatedStore = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  assert.equal(updatedStore.resellers['direct-reseller'].allocated_gb, 4);
  assert.equal(updatedStore.ledger.at(-1).delta_gb, 6);
  assert.match(updatedStore.ledger.at(-1).note, /Récupération admin/);
});
