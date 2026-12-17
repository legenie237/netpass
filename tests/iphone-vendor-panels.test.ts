import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import test, { type TestContext } from 'node:test';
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

async function createPanelMigrationHarness(
  t: TestContext,
  options: { sourceAccounts: any[]; destinationAccounts?: any[]; rejectCreate?: (username: string, attempt: number) => boolean }
) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iphone-panel-migration-'));
  const storePath = path.join(dataDir, 'iphone-npv-store.json');
  const sourceSecret = 'source-migration-secret';
  const destinationSecret = 'destination-migration-secret';
  const envKeys = [
    'IPHONE_MIGRATION_SOURCE_PANEL_URL',
    'IPHONE_MIGRATION_SOURCE_PANEL_USERNAME',
    'IPHONE_MIGRATION_SOURCE_PANEL_PASSWORD',
    'IPHONE_MIGRATION_SOURCE_PANEL_TOKEN',
    'IPHONE_PANEL_URL',
    'IPHONE_PANEL_USERNAME',
    'IPHONE_PANEL_PASSWORD',
    'IPHONE_PANEL_TOKEN',
  ];
  const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  process.env.IPHONE_MIGRATION_SOURCE_PANEL_URL = 'https://source.example.test';
  process.env.IPHONE_MIGRATION_SOURCE_PANEL_TOKEN = sourceSecret;
  process.env.IPHONE_MIGRATION_SOURCE_PANEL_USERNAME = '';
  process.env.IPHONE_MIGRATION_SOURCE_PANEL_PASSWORD = '';
  process.env.IPHONE_PANEL_URL = '';
  process.env.IPHONE_PANEL_USERNAME = '';
  process.env.IPHONE_PANEL_PASSWORD = '';
  process.env.IPHONE_PANEL_TOKEN = '';

  const trackedClients = Object.fromEntries(
    options.sourceAccounts.map((account) => [
      `client-${account.id}`,
      {
        id: `client-${account.id}`,
        reseller_login: 'ordinary-reseller',
        template_id: 'template1',
        template_name: 'Template one',
        display_name: `Client ${account.username}`,
        public_token: 'a'.repeat(32),
        remote_id: account.id,
        username: account.username,
        password: 'stored-password-must-not-be-used',
        quota_gb: (account.trafficLimitBytes || 5 * 1024 ** 3) / 1024 ** 3,
        duration_days: 30,
        max_login: account.maxLogin ?? 1,
        expire_date: account.expireDate || '2030-01-01T00:00:00.000Z',
        enabled: account.enabled ?? true,
        status: account.status || 'active',
        last_used_bytes: account.trafficUsedBytes || 0,
        last_online_sessions: 0,
        last_synced_at: 1,
        created_at: 1,
        updated_at: 1,
      },
    ])
  );
  fs.writeFileSync(
    storePath,
    JSON.stringify({
      version: 2,
      panel: {
        panel_url: 'https://destination.example.test',
        panel_username: '',
        panel_password: '',
        panel_token: destinationSecret,
        default_panel_method: 'SSH WS',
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
          allocated_gb: 5 * options.sourceAccounts.length,
          created_at: 1,
          updated_at: 1,
        },
      },
      clients: trackedClients,
    })
  );

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const admin = req.header('x-test-role') === 'admin';
    (req as express.Request & { session?: unknown }).session = admin
      ? { login: 'root', role: 'admin', isSuperAdmin: true }
      : { login: 'ordinary-reseller', role: 'reseller' };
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
  const destinationAccounts = [...(options.destinationAccounts || [])];
  const createAttempts = new Map<string, number>();
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = String(init?.method || 'GET');
    const headers = new Headers(init?.headers);
    if (url.startsWith('https://source.example.test/')) {
      assert.equal(headers.get('Authorization'), `Bearer ${sourceSecret}`);
      if (url === 'https://source.example.test/api/ssh/accounts' && method === 'GET') {
        return new Response(JSON.stringify(options.sourceAccounts), { status: 200 });
      }
    }
    if (url.startsWith('https://destination.example.test/')) {
      assert.equal(headers.get('Authorization'), `Bearer ${destinationSecret}`);
      if (url === 'https://destination.example.test/api/ssh/accounts' && method === 'GET') {
        return new Response(JSON.stringify(destinationAccounts), { status: 200 });
      }
      if (url === 'https://destination.example.test/api/ssh/accounts' && method === 'POST') {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        const attempt = (createAttempts.get(body.username) || 0) + 1;
        createAttempts.set(body.username, attempt);
        if (options.rejectCreate?.(body.username, attempt)) {
          return new Response(JSON.stringify({ error: `rejected ${destinationSecret}` }), { status: 400 });
        }
        const created = {
          ...body,
          id: `destination-${body.username}`,
          status: body.enabled ? 'active' : 'disabled',
          trafficUsedBytes: 0,
          trafficUploadBytes: 0,
          trafficDownloadBytes: 0,
          onlineSessions: 0,
          lastConnectionAt: null,
          ips: [],
        };
        destinationAccounts.push(created);
        return new Response(JSON.stringify({ account: created }), { status: 201 });
      }
    }
    throw new Error(`Unexpected test panel request: ${method} ${url}`);
  }) as typeof fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = originalEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const address = server.address() as AddressInfo;
  const localFetch = originalFetch;
  return {
    storePath,
    destinationAccounts,
    createAttempts,
    request: (url: string, role: 'admin' | 'vendor' = 'admin', init?: RequestInit) =>
      localFetch(`http://127.0.0.1:${address.port}/api/iphone${url}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', 'x-test-role': role, ...(init?.headers || {}) },
      }),
    secrets: [sourceSecret, destinationSecret, ...options.sourceAccounts.map((account) => account.password).filter(Boolean)],
  };
}

function migrationSourceAccount(id: string, username: string, password = 'source-account-password') {
  return {
    id,
    username,
    password,
    method: 'SSH WS',
    enabled: true,
    status: 'active',
    trafficLimitBytes: 5 * 1024 ** 3,
    trafficUsedBytes: 2 * 1024 ** 3,
    trafficUploadBytes: 1 * 1024 ** 3,
    trafficDownloadBytes: 1 * 1024 ** 3,
    maxLogin: 2,
    onlineSessions: 0,
    expireDate: '2030-01-01T00:00:00.000Z',
    durationDays: 30,
    remark: 'Imported test user',
  };
}

test('panel migration preview is read-only and masks all credentials', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [migrationSourceAccount('source-1', 'customer-one')],
  });

  const denied = await harness.request('/admin/panel/migration/preview', 'vendor');
  assert.equal(denied.status, 403);
  const response = await harness.request('/admin/panel/migration/preview');
  assert.equal(response.status, 200);
  const json = await response.json();
  assert.equal(json.items[0].status, 'ready');
  assert.equal(json.items[0].quota_gb, 5);
  assert.equal(json.items[0].expire_date, '2030-01-01T00:00:00.000Z');
  assert.equal(harness.destinationAccounts.length, 0);
  assert.equal(harness.createAttempts.size, 0);
  for (const secret of harness.secrets) assert.equal(JSON.stringify(json).includes(secret), false);
  assert.match(json.usage_warning, /compteurs de consommation ne sont pas importés/);
});

test('panel migration blocks destination collisions without creating duplicates', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [migrationSourceAccount('source-1', 'customer-one')],
    destinationAccounts: [
      {
        id: 'pre-existing-target',
        username: 'customer-one',
        enabled: true,
        status: 'active',
        trafficLimitBytes: 5 * 1024 ** 3,
        trafficUsedBytes: 0,
        maxLogin: 2,
        onlineSessions: 0,
        expireDate: '2030-01-01T00:00:00.000Z',
        durationDays: 30,
      },
    ],
  });
  const previewResponse = await harness.request('/admin/panel/migration/preview');
  const preview = await previewResponse.json();
  assert.equal(preview.items[0].status, 'collision');
  const runResponse = await harness.request('/admin/panel/migration/run', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id }),
  });
  const result = await runResponse.json();
  assert.equal(result.items[0].status, 'collision');
  assert.equal(harness.destinationAccounts.length, 1);
  assert.equal(harness.createAttempts.size, 0);
});

test('panel migration excludes clients attached to a separate vendor panel', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [migrationSourceAccount('source-1', 'customer-one')],
  });
  const store = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  store.clients['vendor-client'] = {
    ...store.clients['client-source-1'],
    id: 'vendor-client',
    reseller_login: 'ordinary-reseller',
    panel_owner_login: 'vendor-panel-owner',
  };
  delete store.clients['client-source-1'];
  fs.writeFileSync(harness.storePath, JSON.stringify(store));

  const previewResponse = await harness.request('/admin/panel/migration/preview');
  const preview = await previewResponse.json();
  assert.equal(preview.items[0].status, 'other_panel');
  assert.match(preview.items[0].message, /panel vendeur distinct/);

  const runResponse = await harness.request('/admin/panel/migration/run', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id }),
  });
  assert.equal((await runResponse.json()).items[0].status, 'other_panel');
  assert.equal(harness.destinationAccounts.length, 0);
  assert.equal(harness.createAttempts.size, 0);
});

test('panel migration refuses to act on a stale preview', async (t) => {
  const source = migrationSourceAccount('source-1', 'customer-one');
  const harness = await createPanelMigrationHarness(t, { sourceAccounts: [source] });
  const previewResponse = await harness.request('/admin/panel/migration/preview');
  const preview = await previewResponse.json();
  source.trafficLimitBytes = 8 * 1024 ** 3;

  const runResponse = await harness.request('/admin/panel/migration/run', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id }),
  });
  assert.equal(runResponse.status, 409);
  assert.match((await runResponse.json()).error, /ont changé depuis l’aperçu/);
  assert.equal(harness.destinationAccounts.length, 0);
  assert.equal(harness.createAttempts.size, 0);
});

test('panel migration resumes rejected accounts and is idempotent for completed accounts', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [migrationSourceAccount('source-1', 'customer-one'), migrationSourceAccount('source-2', 'customer-two')],
    rejectCreate: (username, attempt) => username === 'customer-two' && attempt === 1,
  });
  const previewResponse = await harness.request('/admin/panel/migration/preview');
  const preview = await previewResponse.json();

  const firstResponse = await harness.request('/admin/panel/migration/run', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id }),
  });
  const firstRun = await firstResponse.json();
  assert.equal(firstRun.migrated, 1);
  assert.equal(firstRun.failed, 1);
  assert.equal(harness.destinationAccounts.length, 1);
  assert.equal(harness.destinationAccounts[0].trafficLimitBytes, 5 * 1024 ** 3);
  assert.equal(harness.destinationAccounts[0].expireDate, '2030-01-01T00:00:00.000Z');
  assert.equal(harness.destinationAccounts[0].password, 'source-account-password');

  const retryResponse = await harness.request('/admin/panel/migration/run', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id }),
  });
  const retryRun = await retryResponse.json();
  assert.equal(retryRun.migrated, 1);
  assert.equal(retryRun.failed, 0);
  assert.equal(retryRun.items.find((item: any) => item.username === 'customer-one').status, 'already_migrated');
  assert.equal(harness.createAttempts.get('customer-one'), 1);
  assert.equal(harness.createAttempts.get('customer-two'), 2);
  assert.equal(harness.destinationAccounts.length, 2);
  for (const secret of harness.secrets) assert.equal(JSON.stringify(firstRun).includes(secret), false);
  const savedStore = fs.readFileSync(harness.storePath, 'utf8');
  assert.equal(savedStore.includes(harness.secrets[0]), false);
  const parsedStore = JSON.parse(savedStore);
  assert.equal(parsedStore.clients['client-source-1'].remote_id, 'destination-customer-one');
  assert.equal(parsedStore.clients['client-source-1'].password, 'source-account-password');
  assert.equal(parsedStore.clients['client-source-1'].quota_gb, 5);
  assert.equal(parsedStore.clients['client-source-1'].expire_date, '2030-01-01T00:00:00.000Z');
  const migrationState = JSON.stringify(parsedStore.panel_migrations);
  for (const secret of harness.secrets) assert.equal(migrationState.includes(secret), false);
});

test('panel migration processes large inventories in resumable bounded batches', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [
      migrationSourceAccount('source-1', 'customer-one'),
      migrationSourceAccount('source-2', 'customer-two'),
      migrationSourceAccount('source-3', 'customer-three'),
    ],
  });
  const previewResponse = await harness.request('/admin/panel/migration/preview');
  const preview = await previewResponse.json();
  const firstResponse = await harness.request('/admin/panel/migration/run', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id }),
  });
  const firstBatch = await firstResponse.json();
  assert.equal(firstBatch.done, false);
  assert.equal(firstBatch.items.length, 2);
  assert.ok(firstBatch.next_cursor);
  assert.equal(harness.destinationAccounts.length, 2);

  const secondResponse = await harness.request('/admin/panel/migration/run', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id, cursor: firstBatch.next_cursor }),
  });
  const secondBatch = await secondResponse.json();
  assert.equal(secondBatch.done, true);
  assert.equal(secondBatch.migrated, 1);
  assert.equal(harness.destinationAccounts.length, 3);
});

test('panel migration blocks accounts when source API omits their password', async (t) => {
  const source = migrationSourceAccount('source-1', 'customer-one');
  delete (source as Partial<typeof source>).password;
  const harness = await createPanelMigrationHarness(t, { sourceAccounts: [source] });
  const previewResponse = await harness.request('/admin/panel/migration/preview');
  const preview = await previewResponse.json();
  assert.equal(preview.items[0].status, 'password_unavailable');
  const runResponse = await harness.request('/admin/panel/migration/run', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id }),
  });
  const result = await runResponse.json();
  assert.equal(result.items[0].status, 'password_unavailable');
  assert.equal(harness.createAttempts.size, 0);
});
