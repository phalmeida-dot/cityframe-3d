// Teste ponta a ponta no Chrome real contra `vite preview`. Uso: node tools/e2e.mjs [cenário...] [--shots dir]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const URL_ = process.env.E2E_URL ?? 'http://localhost:4173/cityframe-3d/';
const args = process.argv.slice(2), si = args.indexOf('--shots'), shots = si >= 0 ? args.splice(si, 2)[1] : 'out/e2e';
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
let failed = 0;
const ok = (n, c, d = '') => { if (!c) failed++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n} ${d}`); };
async function open(name, viewport, mobile = false) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, acceptDownloads: true });
  const page = await ctx.newPage(), errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(URL_);
  await page.getByTestId('app-version').waitFor();
  const overflow = async (l) => { const d = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`${name}: sem overflow (${l})`, d <= 0, String(d)); };
  return { page, errors, overflow, shot: (s) => page.screenshot({ path: `${shots}/${name}-${s}.png` }), done: async () => { ok(`${name}: 0 erros de console`, !errors.length, errors.slice(0, 4).join(' | ')); await ctx.close(); } };
}
async function generate(p, name) {
  await p.page.getByTestId('generate').click();
  await p.page.getByTestId('gate').or(p.page.getByTestId('error')).waitFor({ timeout: 100000 });
  ok(`${name}: gerou e aprovou`, /Aprovada|Approved/.test(await p.page.getByTestId('gate').textContent({ timeout: 1000 }).catch(() => '')), (await p.page.getByTestId('stats').innerText().catch(() => p.page.getByTestId('error').innerText())).replace(/\s+/g, ' ').slice(0, 260));
  await p.page.waitForTimeout(1500);
}
const preset = (id, exports = false) => async () => {
  const p = await open(id, { width: 1440, height: 900 });
  await p.page.getByTestId(`preset-${id}`).click();
  await generate(p, id);
  await p.shot('modelo'); await p.overflow('modelo');
  if (exports) for (const f of ['stl', '3mf', 'obj']) {
    const [d] = await Promise.all([p.page.waitForEvent('download', { timeout: 60000 }), p.page.getByTestId(`export-${f}`).click()]);
    await d.saveAs(`${shots}/${d.suggestedFilename()}`);
    ok(`${id}: exportou ${f}`, true, d.suggestedFilename());
  }
  if (exports) {
    await p.page.getByTestId('section').fill('0.45'); await p.page.waitForTimeout(500); await p.shot('corte');
    await p.page.getByTestId('section').fill('0'); await p.page.getByTestId('wireframe').check(); await p.page.getByTestId('layer-buildings').click(); await p.page.waitForTimeout(500); await p.shot('malha');
  }
  await p.done();
};
const S = {
  async interface() {
    const p = await open('desktop', { width: 1440, height: 900 });
    ok('versão visível', (await p.page.getByTestId('app-version').innerText()) === 'v1.0 · 24/12/2026');
    await p.page.waitForTimeout(5000); await p.shot('mapa'); await p.overflow('mapa');
    await p.page.getByTestId('search-input').fill('Machu Picchu'); await p.page.getByTestId('search-button').click();
    await p.page.getByTestId('search-results').waitFor({ timeout: 15000 });
    const where = await p.page.locator('.where').innerText();
    ok('busca "Machu Picchu" → Peru', /-13\.\d+, -72\.\d+/.test(where), where);
    await p.page.getByTestId('search-input').fill('-22.9519, -43.2105'); await p.page.getByTestId('search-button').click();
    ok('busca por coordenadas', /-22\.9519, -43\.2105/.test(await p.page.locator('.where').innerText()));
    await p.page.getByTestId('lang-en').click();
    ok('alternador EN', /Generate/.test(await p.page.getByTestId('generate').innerText()));
    await p.shot('en'); await p.done();
  },
  async celular() {
    const p = await open('celular', { width: 390, height: 844 }, true);
    await p.page.waitForTimeout(3000); await p.shot('mapa'); await p.overflow('mapa');
    await generate(p, 'celular'); await p.page.evaluate(() => scrollTo(0, 0)); await p.shot('modelo'); await p.overflow('modelo');
    await p.page.getByTestId('gate').scrollIntoViewIfNeeded(); await p.shot('relatorio');
    await p.done();
  },
  // API OSM e Overpass bloqueados: precisa cair para os tiles e avisar; tudo bloqueado: erro claro, sem exportação.
  async queda() {
    const p = await open('queda', { width: 1440, height: 900 });
    await p.page.context().route(/api\.openstreetmap\.org|overpass/, (r) => r.abort());
    await p.page.getByTestId('preset-coliseu').click(); await generate(p, 'queda');
    const n = await p.page.getByTestId('notices').innerText();
    ok('queda: avisa a fonte usada', /openfreemap/.test(n), n.split('\n')[0]);
    await p.page.context().route(/openfreemap/, (r) => r.abort());
    await p.page.getByTestId('search-input').fill('48.2, 16.37'); await p.page.getByTestId('search-button').click(); await p.page.getByTestId('generate').click();
    await p.page.getByTestId('error').waitFor({ timeout: 30000 });
    ok('queda: erro claro e sem exportação', (await p.page.getByTestId('export-stl').count()) === 0, (await p.page.getByTestId('error').innerText()).replace('\n', ' '));
    await p.shot('erro'); await p.page.context().close();
  },
  async perto() {
    const p = await open('perto', { width: 1440, height: 900 });
    await p.page.locator('input[type=range]').first().fill('200'); await generate(p, 'perto'); await p.shot('teatro'); await p.done();
  },
  teatro: preset('teatro-amazonas', true), veneza: preset('veneza'), machu: preset('machu-picchu'), eiffel: preset('torre-eiffel'), coliseu: preset('coliseu'), manhattan: preset('manhattan'), santorini: preset('santorini'), rio: preset('rio'),
};
const names = args.length ? args : ['interface', 'celular', 'teatro', 'machu', 'veneza'];
const res = await Promise.allSettled(names.map((n) => S[n]()));
res.forEach((r, i) => r.status === 'rejected' && ok(names[i], false, String(r.reason).slice(0, 400)));
await browser.close();
console.log(failed ? `${failed} falha(s)` : 'tudo certo');
process.exit(failed ? 1 : 0);
