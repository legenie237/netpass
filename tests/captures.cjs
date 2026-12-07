const { chromium } = require('/opt/node-tools/node_modules/playwright-core');
const fs = require('fs');
const [who, pw, out, ...steps] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:3990/');
  await p.waitForSelector('input[autocomplete=username]', { timeout: 15000 });
  if (who === 'LOGIN') { await p.screenshot({ path: out + '-connexion.png' }); }
  await p.fill('input[autocomplete=username]', who === 'LOGIN' ? 'paul' : who);
  await p.fill('input[autocomplete=current-password]', pw);
  await p.click('button[type=submit]');
  await p.waitForSelector('nav[aria-label="Menu principal"]', { timeout: 15000 });
  await p.waitForTimeout(1500);
  for (const s of steps) {
    const [kind, arg, name] = s.split('|');
    if (kind === 'tab') await p.click(`nav[aria-label="Menu principal"] button:has-text("${arg}")`);
    else if (kind === 'click') await p.click(arg);
    else if (kind === 'fill') { const [sel, val] = arg.split('=>'); await p.fill(sel, val); }
    await p.waitForTimeout(1300);
    if (name) await p.screenshot({ path: `${out}-${name}.png` });
  }
  if (errs.length) console.log('ERREURS', who, errs.slice(0, 5));
  await b.close();
})().catch((e) => { console.error('ECHEC', who, e.message); process.exit(1); });
