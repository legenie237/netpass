const { chromium } = require('playwright');
const out = '/mnt/project-files/netpass-2027/captures/prix-rang/';
async function session(b, who, pw, fn) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://localhost:3990/'); await p.waitForSelector('input[autocomplete=username]');
  await p.fill('input[autocomplete=username]', who); await p.fill('input[autocomplete=current-password]', pw);
  await p.click('button[type=submit]'); await p.waitForSelector('nav[aria-label="Menu principal"]'); await p.waitForTimeout(1500);
  await p.click('nav[aria-label="Menu principal"] button:has-text("Compte")'); await p.waitForTimeout(1000);
  await fn(p);
  if (errs.length) console.log(who, 'ERREURS', errs.slice(0, 5));
  await ctx.close();
}
(async () => {
  const b = await chromium.launch();
  const [paulpw] = process.argv.slice(2);
  await session(b, 'paul', paulpw, async (p) => {
    await p.click('main button:has-text("Prix de mes revendeurs")'); await p.waitForTimeout(2500);
    await p.screenshot({ path: out + '1-vendeur-prix-distributeurs.png', fullPage: true });
    await p.click('button:has-text("Mes revendeurs simples")'); await p.waitForTimeout(1500);
    await p.screenshot({ path: out + '2-vendeur-prix-simples.png', fullPage: true });
  });
  await session(b, 'zoe', 'zoezoe12', async (p) => {
    await p.click('main button:has-text("Mes prix de vente")'); await p.waitForTimeout(2500);
    await p.fill('input[aria-label="Mon prix client pour A-Pass Jour"]', '1200'); await p.waitForTimeout(300);
    await p.screenshot({ path: out + '3-revendeur-mes-prix.png', fullPage: true });
  });
  await b.close();
})().catch((e) => { console.error('ECHEC', e.message.slice(0, 300)); process.exit(1); });
