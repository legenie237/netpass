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

test('client creation form has no suggested packages or prices but keeps individual settings', () => {
  const source = fs.readFileSync(new URL('../src/components/iphone/IphoneNpvResellerPanel.tsx', import.meta.url), 'utf8');
  const createFormStart = source.indexOf('{/* MODAL: CREATE CLIENT */}');
  const nextModalStart = source.indexOf('{/* MODAL: PACK CLIENT', createFormStart);
  assert.notEqual(createFormStart, -1);
  assert.notEqual(nextModalStart, -1);
  const createForm = source.slice(createFormStart, nextModalStart);

  assert.doesNotMatch(createForm, /Forfaits rapides|Quick offers|suggested_price_fcfa/);
  assert.match(createForm, /Quota en Go/);
  assert.match(createForm, /Durée \(jours\)/);
  assert.match(createForm, /Sessions max/);
});

test('remote per-client quota changes are persisted even when other account fields are unchanged', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iphone-client-quota-sync-'));
  const storePath = path.join(dataDir, 'iphone-npv-store.json');
  const expireDate = '2030-01-01T00:00:00.000Z';
  fs.writeFileSync(
    storePath,
    JSON.stringify({
      version: 2,
      panel: {
        panel_url: 'https://panel.example.test',
        panel_token: 'panel-token',
        refund_policy: 'remaining',
      },
      templates: {
        template1: {
          id: 'template1',
          name: 'Template one',
          operator: 'Operator',
          enabled: true,
          protocol: { sshHost: '' },
        },
      },
      resellers: {
        'ordinary-reseller': {
          login: 'ordinary-reseller',
          enabled: true,
          credited_gb: 100,
          allocated_gb: 5,
          created_at: 1,
          updated_at: 1,
        },
      },
      clients: {
        client1: {
          id: 'client1',
          reseller_login: 'ordinary-reseller',
          template_id: 'template1',
          template_name: 'Template one',
          display_name: 'Customer One',
          public_token: 'a'.repeat(32),
          remote_id: 'remote-client1',
          username: 'customer-one',
          password: 'secret-password',
          quota_gb: 5,
          duration_days: 30,
          max_login: 1,
          expire_date: expireDate,
          enabled: true,
          status: 'active',
          last_used_bytes: 0,
          last_online_sessions: 0,
          last_connection_at: null,
          ips: [],
          last_synced_at: 1,
          created_at: 1,
          updated_at: 1,
        },
      },
    })
  );
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as express.Request & { session?: unknown }).session = { login: 'ordinary-reseller', role: 'reseller' };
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
  globalThis.fetch = (async (input: string | URL | Request) => {
    assert.equal(String(input), 'https://panel.example.test/api/ssh/accounts');
    return new Response(
      JSON.stringify([
        {
          id: 'remote-client1',
          username: 'customer-one',
          enabled: true,
          status: 'active',
          trafficLimitBytes: 10 * 1024 ** 3,
          trafficUsedBytes: 0,
          trafficUploadBytes: 0,
          trafficDownloadBytes: 0,
          maxLogin: 1,
          onlineSessions: 0,
          expireDate,
          durationDays: 30,
          lastConnectionAt: null,
          ips: [],
        },
      ]),
      { status: 200 }
    );
  }) as typeof fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const address = server.address() as AddressInfo;
  const response = await originalFetch(`http://127.0.0.1:${address.port}/api/iphone/reseller/dashboard`);
  assert.equal(response.status, 200);
  const dashboard = await response.json();
  assert.equal(dashboard.clients[0].quota_gb, 10);
  const updatedStore = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  assert.equal(updatedStore.clients.client1.quota_gb, 10);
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

test('client creation corrects a panel default expiry to the selected number of days', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iphone-client-duration-'));
  fs.writeFileSync(
    path.join(dataDir, 'iphone-npv-store.json'),
    JSON.stringify({
      version: 2,
      panel: {
        panel_url: 'https://panel.example.test',
        panel_token: 'panel-token',
        refund_policy: 'remaining',
      },
      templates: {
        template1: {
          id: 'template1',
          name: 'Template one',
          operator: 'Operator',
          panel_method: 'SSH WS',
          enabled: true,
          protocol: { sshHost: '' },
        },
      },
      resellers: {
        'ordinary-reseller': {
          login: 'ordinary-reseller',
          enabled: true,
          credited_gb: 100,
          allocated_gb: 0,
          created_at: 1,
          updated_at: 1,
        },
      },
    })
  );
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as express.Request & { session?: unknown }).session = { login: 'ordinary-reseller', role: 'reseller' };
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
  const remoteRequests: { url: string; method: string; body: any }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = String(init?.method || 'GET');
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    remoteRequests.push({ url, method, body });
    if (url === 'https://panel.example.test/api/ssh/accounts' && method === 'POST') {
      return new Response(
        JSON.stringify({
          account: {
            id: 'remote-client1',
            username: body.username,
            enabled: true,
            trafficLimitBytes: body.trafficLimitBytes,
            durationDays: 30,
            expireDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          },
        }),
        { status: 201 }
      );
    }
    if (url === 'https://panel.example.test/api/ssh/accounts/remote-client1/renew' && method === 'POST') {
      return new Response(JSON.stringify({ expireDate: body.expireDate, enabled: true, status: 'active' }), { status: 200 });
    }
    throw new Error(`Unexpected panel request: ${method} ${url}`);
  }) as typeof fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const address = server.address() as AddressInfo;
  const response = await originalFetch(`http://127.0.0.1:${address.port}/api/iphone/reseller/clients`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      template_id: 'template1',
      display_name: 'Customer One',
      quota_gb: 5,
      duration_days: 7,
      max_login: 1,
    }),
  });
  assert.equal(response.status, 201);
  const payload = await response.json();
  const createRequest = remoteRequests.find((request) => request.url.endsWith('/api/ssh/accounts') && request.method === 'POST');
  const renewRequest = remoteRequests.find((request) => request.url.endsWith('/remote-client1/renew'));
  assert.equal(createRequest?.body.trafficLimitBytes, 5 * 1024 ** 3);
  assert.equal(createRequest?.body.durationDays, 7);
  assert.equal(renewRequest?.body.addDurationDays, 7);
  assert.equal(payload.client.quota_gb, 5);
  assert.equal(payload.client.duration_days, 7);
  assert.ok(Math.abs(Date.parse(payload.client.expire_date) - Date.parse(renewRequest?.body.expireDate)) < 1000);
});

test('public client usage link exposes only consumption counters, not setup or SSH details', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iphone-public-usage-'));
  fs.writeFileSync(
    path.join(dataDir, 'iphone-npv-store.json'),
    JSON.stringify({
      version: 2,
      panel: { panel_url: '', panel_username: '', panel_password: '', panel_token: '' },
      templates: {
        template1: {
          id: 'template1',
          name: 'Hidden template',
          description: 'Private setup instructions',
          operator: 'Hidden operator',
          protocol: { sshHost: 'ssh.internal.example' },
        },
      },
      resellers: {
        'direct-reseller': { support_phone: '+237600000000', whatsapp_signature: 'Private support note' },
      },
      clients: {
        client1: {
          id: 'client1',
          reseller_login: 'direct-reseller',
          template_id: 'template1',
          template_name: 'Hidden template',
          display_name: 'Customer One',
          public_token: 'a'.repeat(32),
          username: 'secret-user',
          password: 'secret-password',
          quota_gb: 5,
          duration_days: 7,
          max_login: 1,
          expire_date: '2026-12-18T00:00:00.000Z',
          enabled: true,
          status: 'active',
          last_used_bytes: 2 * 1024 ** 3,
          last_online_sessions: 1,
          remote_id: 'remote-client1',
          created_at: 1,
          updated_at: 1,
        },
      },
    })
  );
  const app = express();
  app.use(express.json());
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
  const response = await fetch(`http://127.0.0.1:${address.port}/api/iphone/public/card/${'a'.repeat(32)}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const json = await response.json();
  assert.deepEqual(Object.keys(json.card).sort(), ['display_name', 'quota_gb', 'remaining_gb', 'usage_pct', 'used_gb', 'used_mb']);
  assert.equal(JSON.stringify(json).includes('secret-password'), false);
  assert.equal(JSON.stringify(json).includes('ssh.internal.example'), false);
  assert.equal(json.card.used_gb, 2);
  assert.equal(json.card.remaining_gb, 3);
});
