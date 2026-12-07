const { chromium } = require('/opt/node-tools/node_modules/playwright-core');
const out = '/mnt/project-files/netpass-2027/captures/admin/';
const [who, pw, pref] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0,200)));
  await p.goto('http://localhost:3991/'); await p.waitForSelector('input[autocomplete=username]');
  await p.fill('input[autocomplete=username]', who); await p.fill('input[autocomplete=current-password]', pw);
  await p.click('button[type=submit]'); await p.waitForSelector('nav[aria-label="Menu principal"]'); await p.waitForTimeout(1500);
  await p.click('nav[aria-label="Menu principal"] button:has-text("Compte")'); await p.waitForTimeout(1000);
  await p.screenshot({ path: out + pref + '-compte.png' });
  const titres = await p.$$eval('main button b', (bs) => bs.map((b) => b.textContent));
  console.log(titres);
  let i = 0;
  for (const t of ['Mon compte Geny', 'Bot WhatsApp', 'Argent et retraits', 'Clé API Geny', 'Prix de mes revendeurs', 'Annonces']) {
    if (!titres.includes(t)) continue;
    i++;
    await p.click(`main button:has-text("${t}")`); await p.waitForTimeout(2500);
    await p.screenshot({ path: `${out}${pref}-outil-${i}.png` });
    await p.click('button[aria-label="Retour"]'); await p.waitForTimeout(500);
  }
  if (errs.length) console.log('ERREURS', errs.slice(0, 8));
  await b.close();
})().catch((e) => { console.error('ECHEC', e.message.slice(0,300)); process.exit(1); });
