const { chromium } = require('playwright');
const B = 'http://localhost:3990';
const OUT = process.argv[2];
const fs = require('fs');
const PW = { admin: fs.readFileSync('/tmp/np-admin-pw', 'utf8').trim(), paul: fs.readFileSync('/tmp/np-paul-pw', 'utf8').trim(), 'awa.ngo-ebe': 'awaawa12', zoe: 'zoezoe12' };
(async () => {
  const b = await chromium.launch();
  async function session(login, guide = false) {
    const ctx = await b.newContext({ viewport: { width: 390, height: (global.H || 844) }, deviceScaleFactor: 2 });
    const r = await ctx.request.post(B + '/api/v1/portal/login', { data: { login, password: PW[login] } });
    if (!r.ok()) throw new Error('login ' + login + ' ' + r.status());
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('ERREUR PAGE', login, e.message));
    await p.addInitScript((g) => { localStorage.setItem('np_derniers_numeros', JSON.stringify(['677112233', '699123456', '655001122'])); if (!g) localStorage.setItem('np_guide_c_vu', '1'); }, guide);
    return p;
  }
  const shot = async (p, name, full = false) => { if (full) { await p.setViewportSize({ width: 390, height: 1500 }); await p.reload(); } else await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/${name}.png` }); console.log('ok', name); };
  // Vendeur
  let p = await session('paul', true);
  await p.goto(B + '/revendeur#accueil'); await shot(p, '0-guide-premier-lancement');
  await p.context().close();
  p = await session('paul');
  await p.goto(B + '/revendeur#accueil'); await shot(p, '1-vendeur-accueil', true);
  await p.getByRole('button', { name: /A-Pass Jour/ }).first().click(); await shot(p, '2-vendeur-vente-rapide');
  await p.goto(B + '/revendeur#accueil'); await p.reload(); await p.waitForTimeout(800);
  await p.getByLabel('Chercher un revendeur').first().fill('zo'); await p.keyboard.press('Enter'); await shot(p, '3-vendeur-recherche-reseau');
  await p.goto(B + '/revendeur#compte'); await p.reload(); await shot(p, '4-vendeur-compte', true);
  await p.getByRole('radio', { name: 'Clair' }).click(); await p.goto(B + '/revendeur#accueil'); await p.reload(); await shot(p, '4b-vendeur-accueil-mode-clair', true);
  await p.context().close();
  // Distributeur
  p = await session('awa.ngo-ebe');
  await p.goto(B + '/revendeur#accueil'); await shot(p, '5-distributeur-accueil', true);
  await p.context().close();
  // Revendeur simple
  p = await session('zoe');
  await p.goto(B + '/revendeur#accueil'); await shot(p, '6-revendeur-accueil');
  await p.getByRole('button', { name: /A-Pass Jour/ }).first().click(); await shot(p, '7-revendeur-payer-en-2-touches');
  await p.context().close();
  // Admin
  p = await session('admin');
  await p.goto(B + '/revendeur#accueil'); await shot(p, '8-admin-accueil', true);
  await p.goto(B + '/revendeur#compte'); await p.reload(); await shot(p, '9-admin-compte', true);
  await p.context().close();
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
