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

test('admin console keeps client purge separate from balance reset with exact confirmation prompts', () => {
  const source = fs.readFileSync(new URL('../src/components/iphone/IphoneNpvAdminPanel.tsx', import.meta.url), 'utf8');
  assert.match(source, /Zone de danger · supprimer les clients iPhone/);
  assert.match(source, /Réinitialiser les soldes disponibles iPhone/);
  assert.match(source, /Type exactly SUPPRIMER to continue/);
  assert.match(source, /Type exactly RESTAURER to continue/);
  assert.match(source, /Separate from deleting clients/);
  assert.match(source, /available-quota-reset\/rollback/);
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
  options: {
    sourceAccounts: any[];
    destinationAccounts?: any[];
    vendorPanelAccounts?: any[];
    rejectCreate?: (username: string, attempt: number) => boolean;
    rejectDelete?: (remoteId: string, attempt: number) => boolean;
  }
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
  const vendorPanelAccounts = [...(options.vendorPanelAccounts || [])];
  const createAttempts = new Map<string, number>();
  const deleteAttempts = new Map<string, number>();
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
      const deleteMatch = url.match(/^https:\/\/destination\.example\.test\/api\/ssh\/accounts\/([^/?]+)$/);
      if (deleteMatch && method === 'DELETE') {
        const remoteId = decodeURIComponent(deleteMatch[1]);
        const attempt = (deleteAttempts.get(remoteId) || 0) + 1;
        deleteAttempts.set(remoteId, attempt);
        if (options.rejectDelete?.(remoteId, attempt)) {
          return new Response(JSON.stringify({ error: `rejected ${destinationSecret}` }), { status: 500 });
        }
        const accountIndex = destinationAccounts.findIndex((account) => account.id === remoteId);
        if (accountIndex < 0) return new Response(JSON.stringify({ error: 'missing' }), { status: 404 });
        destinationAccounts.splice(accountIndex, 1);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
    }
    if (url.startsWith('https://vendor-panel.example.test/')) {
      assert.equal(headers.get('Authorization'), 'Bearer vendor-panel-secret');
      const deleteMatch = url.match(/^https:\/\/vendor-panel\.example\.test\/api\/ssh\/accounts\/([^/?]+)$/);
      if (deleteMatch && method === 'DELETE') {
        const remoteId = decodeURIComponent(deleteMatch[1]);
        const attempt = (deleteAttempts.get(remoteId) || 0) + 1;
        deleteAttempts.set(remoteId, attempt);
        if (options.rejectDelete?.(remoteId, attempt)) {
          return new Response(JSON.stringify({ error: 'vendor delete rejected' }), { status: 500 });
        }
        const accountIndex = vendorPanelAccounts.findIndex((account) => account.id === remoteId);
        if (accountIndex < 0) return new Response(JSON.stringify({ error: 'missing' }), { status: 404 });
        vendorPanelAccounts.splice(accountIndex, 1);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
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
    vendorPanelAccounts,
    createAttempts,
    deleteAttempts,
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

test('admin client purge previews and removes only linked NPV records and accounts', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [
      migrationSourceAccount('source-1', 'customer-one'),
      migrationSourceAccount('source-2', 'customer-two'),
    ],
    destinationAccounts: [
      { id: 'target-global-one', username: 'customer-two' },
      { id: 'unrelated-global-account', username: 'not-in-netpass' },
    ],
    vendorPanelAccounts: [
      { id: 'target-vendor-one', username: 'customer-one' },
      { id: 'unrelated-vendor-account', username: 'also-not-in-netpass' },
    ],
  });
  const store = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  store.clients['client-source-1'].remote_id = 'target-vendor-one';
  store.clients['client-source-1'].panel_owner_login = 'vendor-one';
  store.clients['client-source-2'].remote_id = 'target-global-one';
  store.clients['client-no-remote'] = {
    ...store.clients['client-source-1'],
    id: 'client-no-remote',
    remote_id: undefined,
    panel_owner_login: undefined,
    username: 'customer-no-remote',
    public_token: 'b'.repeat(32),
  };
  store.resellers['ordinary-reseller'].credited_gb = 321;
  store.resellers['ordinary-reseller'].allocated_gb = 25;
  store.panel.updated_at = 123;
  store.ledger = [{ id: 'keep-ledger', type: 'admin_credit', delta_gb: 10 }];
  store.packages = { 'keep-package': { id: 'keep-package', name: 'Keep package', quota_gb: 10 } };
  store.vendor_panels = {
    'vendor-one': {
      enabled: true,
      panel: {
        panel_url: 'https://vendor-panel.example.test',
        panel_username: '',
        panel_password: '',
        panel_token: 'vendor-panel-secret',
        default_panel_method: 'SSH WS',
        refund_policy: 'remaining',
        updated_at: 456,
      },
    },
  };
  store.panel_migrations = { 'keep-migration-state': { state: 'completed' } };
  store.quota_reset_backups = { 'keep-reset-backup': { id: 'keep-reset-backup', entries: {} } };
  fs.writeFileSync(harness.storePath, JSON.stringify(store));
  const preservedBefore = {
    resellers: store.resellers,
    ledger: store.ledger,
    packages: store.packages,
    templates: store.templates,
    panel: store.panel,
    vendor_panels: store.vendor_panels,
    panel_migrations: store.panel_migrations,
    quota_reset_backups: store.quota_reset_backups,
  };

  assert.equal((await harness.request('/admin/clients/purge/preview', 'vendor')).status, 403);
  const previewResponse = await harness.request('/admin/clients/purge/preview');
  assert.equal(previewResponse.status, 200);
  const preview = await previewResponse.json();
  assert.equal(preview.dry_run, true);
  assert.equal(preview.client_count, 3);
  assert.equal(preview.linked_remote_accounts, 2);
  assert.equal(preview.vendor_panel_accounts, 1);
  assert.equal(preview.missing_remote_ids, 1);
  assert.equal(preview.preserves.balances, true);
  assert.equal(harness.destinationAccounts.length, 2);
  assert.equal(harness.vendorPanelAccounts.length, 2);
  assert.equal(harness.deleteAttempts.size, 0);

  const rejected = await harness.request('/admin/clients/purge', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id, confirmation: 'supprimer' }),
  });
  assert.equal(rejected.status, 400);
  assert.equal(harness.deleteAttempts.size, 0);

  const response = await harness.request('/admin/clients/purge', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id, confirmation: 'SUPPRIMER' }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.deleted_records, 3);
  assert.equal(result.deleted_remote_accounts, 2);
  assert.equal(result.failed, 0);
  assert.equal(result.remaining_clients, 0);
  assert.equal(harness.deleteAttempts.get('target-vendor-one'), 1);
  assert.equal(harness.deleteAttempts.get('target-global-one'), 1);
  assert.deepEqual(harness.destinationAccounts.map((account) => account.id), ['unrelated-global-account']);
  assert.deepEqual(harness.vendorPanelAccounts.map((account) => account.id), ['unrelated-vendor-account']);

  const saved = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  assert.deepEqual(saved.clients, {});
  for (const key of [
    'resellers',
    'ledger',
    'packages',
    'templates',
    'panel',
    'vendor_panels',
    'panel_migrations',
    'quota_reset_backups',
  ] as const) {
    assert.deepEqual(saved[key], preservedBefore[key]);
  }
});

test('admin client purge keeps failed records for retry and is idempotent', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [
      migrationSourceAccount('source-1', 'customer-one'),
      migrationSourceAccount('source-2', 'customer-two'),
    ],
    destinationAccounts: [
      { id: 'target-one', username: 'customer-one' },
      { id: 'target-two', username: 'customer-two' },
      { id: 'unrelated-account', username: 'not-in-netpass' },
    ],
    rejectDelete: (remoteId, attempt) => remoteId === 'target-two' && attempt === 1,
  });
  const store = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  store.clients['client-source-1'].remote_id = 'target-one';
  store.clients['client-source-2'].remote_id = 'target-two';
  fs.writeFileSync(harness.storePath, JSON.stringify(store));

  const firstPreview = await (await harness.request('/admin/clients/purge/preview')).json();
  const firstRun = await harness.request('/admin/clients/purge', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: firstPreview.preview_id, confirmation: 'SUPPRIMER' }),
  });
  assert.equal(firstRun.status, 200);
  const firstResult = await firstRun.json();
  assert.equal(firstResult.deleted_records, 1);
  assert.equal(firstResult.failed, 1);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(harness.storePath, 'utf8')).clients), ['client-source-2']);
  assert.deepEqual(harness.destinationAccounts.map((account) => account.id).sort(), ['target-two', 'unrelated-account']);

  const retryPreview = await (await harness.request('/admin/clients/purge/preview')).json();
  assert.equal(retryPreview.client_count, 1);
  const retryResponse = await harness.request('/admin/clients/purge', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: retryPreview.preview_id, confirmation: 'SUPPRIMER' }),
  });
  const retryResult = await retryResponse.json();
  assert.equal(retryResult.deleted_records, 1);
  assert.equal(retryResult.failed, 0);
  assert.deepEqual(harness.destinationAccounts.map((account) => account.id), ['unrelated-account']);
  assert.equal(harness.deleteAttempts.get('target-two'), 2);

  const emptyPreview = await (await harness.request('/admin/clients/purge/preview')).json();
  const emptyRun = await harness.request('/admin/clients/purge', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: emptyPreview.preview_id, confirmation: 'SUPPRIMER' }),
  });
  assert.equal((await emptyRun.json()).deleted_records, 0);
  assert.equal(harness.destinationAccounts.length, 1);
});

test('reseller quota reset previews all account kinds, preserves ledger and supports guarded rollback', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [migrationSourceAccount('source-1', 'customer-one')],
  });
  const store = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  store.resellers['ordinary-reseller'].credited_gb = 100;
  store.resellers['ordinary-reseller'].allocated_gb = 5;
  store.resellers['vendor-one'] = {
    login: 'vendor-one',
    enabled: true,
    credited_gb: 30,
    allocated_gb: 10,
    note: 'vendor',
    created_at: 1,
    updated_at: 10,
  };
  store.resellers.distributor = {
    login: 'distributor',
    enabled: true,
    credited_gb: 10,
    allocated_gb: 10,
    note: 'distributor',
    created_at: 1,
    updated_at: 11,
  };
  store.resellers.inconsistent = {
    login: 'inconsistent',
    enabled: false,
    credited_gb: 4,
    allocated_gb: 8,
    note: 'preserve inconsistent pre-existing balance',
    created_at: 1,
    updated_at: 12,
  };
  store.ledger = [{ id: 'ledger-1', type: 'admin_credit', delta_gb: 50, note: 'do not alter history' }];
  store.packages = { 'package-1': { id: 'package-1', name: 'Existing package' } };
  store.templates = { template1: { ...store.templates.template1, name: 'Existing template' } };
  store.panel.refund_policy = 'unused_only';
  store.panel.updated_at = 123;
  store.vendor_panels = {};
  store.quota_reset_backups = {};
  fs.writeFileSync(harness.storePath, JSON.stringify(store));
  const before = JSON.parse(JSON.stringify(store));

  assert.equal((await harness.request('/admin/resellers/available-quota-reset/preview', 'vendor')).status, 403);
  const previewResponse = await harness.request('/admin/resellers/available-quota-reset/preview');
  assert.equal(previewResponse.status, 200);
  const preview = await previewResponse.json();
  assert.equal(preview.dry_run, true);
  assert.equal(preview.reseller_count, 4);
  assert.equal(preview.accounts_to_reset, 2);
  assert.equal(preview.already_zero, 2);
  assert.equal(preview.inconsistent_accounts, 1);
  assert.equal(preview.invalid_accounts, 0);
  assert.equal(preview.available_gb_to_reset, 115);

  const wrongConfirmation = await harness.request('/admin/resellers/available-quota-reset', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id, confirmation: 'RESTAURER' }),
  });
  assert.equal(wrongConfirmation.status, 400);
  assert.equal(JSON.parse(fs.readFileSync(harness.storePath, 'utf8')).resellers['ordinary-reseller'].credited_gb, 100);

  const resetResponse = await harness.request('/admin/resellers/available-quota-reset', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id, confirmation: 'SUPPRIMER' }),
  });
  assert.equal(resetResponse.status, 200);
  const reset = await resetResponse.json();
  assert.equal(reset.reset_accounts, 2);
  assert.equal(reset.available_gb_zeroed, 115);
  assert.equal(reset.ledger_changed, false);
  assert.ok(reset.backup_id);
  const resetStore = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  assert.equal(resetStore.resellers['ordinary-reseller'].credited_gb, 5);
  assert.equal(resetStore.resellers['ordinary-reseller'].allocated_gb, 5);
  assert.equal(resetStore.resellers['vendor-one'].credited_gb, 10);
  assert.equal(resetStore.resellers['vendor-one'].allocated_gb, 10);
  assert.equal(resetStore.resellers.distributor.credited_gb, 10);
  assert.equal(resetStore.resellers.inconsistent.credited_gb, 4);
  assert.equal(resetStore.resellers.inconsistent.allocated_gb, 8);
  assert.deepEqual(resetStore.ledger, before.ledger);
  assert.deepEqual(resetStore.packages, before.packages);
  assert.deepEqual(resetStore.templates, before.templates);
  assert.deepEqual(resetStore.panel, before.panel);
  assert.deepEqual(resetStore.vendor_panels, before.vendor_panels);
  for (const account of Object.values(resetStore.resellers) as Array<{ credited_gb: number; allocated_gb: number }>) {
    assert.ok(Math.max(0, account.credited_gb - account.allocated_gb) <= 0.001);
  }

  const wrongRollback = await harness.request('/admin/resellers/available-quota-reset/rollback', 'admin', {
    method: 'POST',
    body: JSON.stringify({ backup_id: reset.backup_id, confirmation: 'SUPPRIMER' }),
  });
  assert.equal(wrongRollback.status, 400);
  const rollbackResponse = await harness.request('/admin/resellers/available-quota-reset/rollback', 'admin', {
    method: 'POST',
    body: JSON.stringify({ backup_id: reset.backup_id, confirmation: 'RESTAURER' }),
  });
  assert.equal(rollbackResponse.status, 200);
  assert.equal((await rollbackResponse.json()).restored_accounts, 2);
  const restoredStore = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  assert.equal(restoredStore.resellers['ordinary-reseller'].credited_gb, 100);
  assert.equal(restoredStore.resellers['vendor-one'].credited_gb, 30);
  assert.deepEqual(restoredStore.ledger, before.ledger);
  assert.ok(restoredStore.quota_reset_backups[reset.backup_id].rolled_back_at);
});

test('reseller quota reset rejects stale previews and refuses rollback over newer balance activity', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [migrationSourceAccount('source-1', 'customer-one')],
  });
  const preview = await (await harness.request('/admin/resellers/available-quota-reset/preview')).json();
  const creditBefore = await harness.request('/admin/resellers/ordinary-reseller/adjust-gb', 'admin', {
    method: 'POST',
    body: JSON.stringify({ gb: 100, mode: 'credit' }),
  });
  assert.equal(creditBefore.status, 200);
  const staleRun = await harness.request('/admin/resellers/available-quota-reset', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id, confirmation: 'SUPPRIMER' }),
  });
  assert.equal(staleRun.status, 409);
  assert.equal(JSON.parse(fs.readFileSync(harness.storePath, 'utf8')).resellers['ordinary-reseller'].credited_gb, 200);

  const freshPreview = await (await harness.request('/admin/resellers/available-quota-reset/preview')).json();
  const resetResponse = await harness.request('/admin/resellers/available-quota-reset', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: freshPreview.preview_id, confirmation: 'SUPPRIMER' }),
  });
  const reset = await resetResponse.json();
  const afterReset = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  const newCredit = await harness.request('/admin/resellers/ordinary-reseller/adjust-gb', 'admin', {
    method: 'POST',
    body: JSON.stringify({ gb: 1, mode: 'credit' }),
  });
  assert.equal(newCredit.status, 200);
  const rollback = await harness.request('/admin/resellers/available-quota-reset/rollback', 'admin', {
    method: 'POST',
    body: JSON.stringify({ backup_id: reset.backup_id, confirmation: 'RESTAURER' }),
  });
  assert.equal(rollback.status, 409);
  const afterRejectedRollback = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  assert.equal(afterRejectedRollback.resellers['ordinary-reseller'].credited_gb, afterReset.resellers['ordinary-reseller'].credited_gb + 1);
  assert.equal(afterRejectedRollback.quota_reset_backups[reset.backup_id].rolled_back_at, undefined);
});

test('reseller quota reset blocks invalid balance rows without partial changes', async (t) => {
  const harness = await createPanelMigrationHarness(t, {
    sourceAccounts: [migrationSourceAccount('source-1', 'customer-one')],
  });
  const store = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  store.resellers.invalid = {
    login: 'invalid',
    enabled: true,
    credited_gb: -1,
    allocated_gb: 0,
    created_at: 1,
    updated_at: 1,
  };
  fs.writeFileSync(harness.storePath, JSON.stringify(store));
  const preview = await (await harness.request('/admin/resellers/available-quota-reset/preview')).json();
  assert.equal(preview.invalid_accounts, 1);
  const response = await harness.request('/admin/resellers/available-quota-reset', 'admin', {
    method: 'POST',
    body: JSON.stringify({ preview_id: preview.preview_id, confirmation: 'SUPPRIMER' }),
  });
  assert.equal(response.status, 409);
  const saved = JSON.parse(fs.readFileSync(harness.storePath, 'utf8'));
  assert.equal(saved.resellers['ordinary-reseller'].credited_gb, 100);
  assert.equal(saved.resellers.invalid.credited_gb, -1);
  assert.deepEqual(saved.quota_reset_backups, {});
});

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
