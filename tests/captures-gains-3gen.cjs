const { chromium } = require('/opt/node-tools/node_modules/playwright-core');
const fs = require('fs');
const out = '/mnt/project-files/netpass-2027/captures/gains-3gen/';
const jar = (who) => fs.readFileSync('/tmp/c3-' + who, 'utf8').split('\n').filter((l) => l.includes('geny_')).map((l) => { const c = l.split('\t'); return { name: c[5], value: c[6], domain: 'localhost', path: '/' }; });
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  async function page(who) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
    await ctx.addCookies(jar(who));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(who + ' ' + String(e)));
    await p.goto('http://localhost:3995/#reseau');
    await p.waitForSelector('nav[aria-label="Menu principal"]', { timeout: 30000 });
    await p.waitForTimeout(2500);
    return p;
  }
  const p = await page('paul');
  await p.screenshot({ path: out + '1-reseau-vendeur.png' });
  await p.click('text=Ce que je gagne sur mes distributeurs'); await p.waitForTimeout(1200);
  await p.screenshot({ path: out + '2-mes-gains-reseau.png' });
  await p.click('[role=dialog] button:has-text("Awa")'); await p.waitForTimeout(900);
  await p.screenshot({ path: out + '3-detail-distributeur.png' });
  await p.reload(); await p.waitForTimeout(2500);
  await p.click('button:has-text("Revendeurs simples")'); await p.waitForTimeout(600);
  await p.click('button:has-text("Zoe")'); await p.waitForTimeout(700);
  await p.click('button:has-text("Modifier ses prix")'); await p.waitForTimeout(1500);
  await p.screenshot({ path: out + '4-prix-de-zoe.png' });
  const a = await page('awa');
  await a.screenshot({ path: out + '5-reseau-distributeur.png' });
  await a.click('button:has-text("Ajouter quelqu")'); await a.waitForTimeout(700);
  await a.screenshot({ path: out + '6-ajout-sous-distributeur.png' });
  if (errs.length) console.log('ERREURS', errs.slice(0, 5));
  await b.close();
})().catch((e) => { console.error('ECHEC', e.message); process.exit(1); });
