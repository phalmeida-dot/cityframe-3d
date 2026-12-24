// Teste ponta a ponta no Chrome real contra `vite preview`. Uso: node tools/e2e.mjs [cenário...] [--shots dir]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const URL_ = process.env.E2E_URL ?? 'http://localhost:4173/cityframe-3d/';
const args = process.argv.slice(2), si = args.indexOf('--shots'), shots = si >= 0 ? args.splice(si, 2)[1] : 'out/e2e';
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
let failed = 0;
const ok = (n, c, d = '') => { if (!c) failed++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n} ${d}`); };
async function open(name, viewport, mobile = false, scale = 1) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile, acceptDownloads: true });
  const page = await ctx.newPage(), errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(URL_);
  await page.getByTestId('app-version').waitFor();
  const overflow = async (l) => { const d = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`${name}: sem overflow (${l})`, d <= 0, String(d)); };
  return { page, errors, overflow, shot: (s) => page.screenshot({ path: `${shots}/${name}-${s}.png` }), done: async () => { ok(`${name}: 0 erros de console`, !errors.length, errors.slice(0, 4).join(' | ')); await ctx.close(); } };
}
async function generate(p, name) { await p.page.getByTestId('generate').click(); await ready(p, name); }
async function ready(p, name) {
  await p.page.getByTestId('progress').waitFor({ timeout: 3000 }).catch(() => {}); // sem isto valeria o resultado anterior
  await p.page.getByTestId('gate').or(p.page.getByTestId('error')).waitFor({ timeout: 100000 });
  ok(`${name}: gerou e aprovou`, /Aprovada|Approved/.test(await p.page.getByTestId('gate').textContent({ timeout: 15000 }).catch(() => '')), (await p.page.getByTestId('stats').innerText().catch(() => p.page.getByTestId('error').innerText())).replace(/\s+/g, ' ').slice(0, 260));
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
/** Marco de Manaus pelo destaque do catálogo, com "Ver monumento"; a captura é só da cena, em 2×. */
const marco = (key, file) => async () => {
  const p = await open(key, { width: 1600, height: 1000 }, false, 2), { page } = p;
  await page.getByTestId(`featured-${key}`).click(); await ready(p, key);
  await page.getByTestId('focus').click(); await page.waitForTimeout(2500);
  await page.getByTestId('preview').screenshot({ path: `${shots}/${file}.png` }); await p.done();
};
const S = {
  async interface() {
    const p = await open('desktop', { width: 1440, height: 900 });
    ok('versão visível', (await p.page.getByTestId('app-version').innerText()) === 'v2.1 · 24/12/2026');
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
  // v2.1: catálogo, busca, filtros, clique × arrasto, foco e os toggles.
  async catalogo() {
    const p = await open('v21', { width: 1440, height: 940 }), { page } = p, id = (x) => page.getByTestId(x);
    await id('catalog').waitFor();
    const total = +(await id('catalog-count').innerText()).replace(/\D/g, ''); ok('catálogo: 1.000+ destinos', total >= 1000, String(total));
    const dom = await id('catalog-item').count(); ok('catálogo: lista virtualizada', dom > 5 && dom < 40, `${dom} linhas no DOM`);
    ok('toggles no estado inicial', !(await id('solo-monument').isChecked()) && (await id('detail-surroundings').isChecked()));
    await id('catalog-search').fill('sao paulo'); await page.waitForTimeout(300); ok('busca sem acento', /São Paulo/.test(await id('catalog-item').first().innerText()), (await id('catalog-count').innerText()));
    await id('catalog-search').fill(''); await id('catalog-continent').selectOption('AF'); await id('catalog-country').selectOption('EG'); await id('catalog-type').selectOption('t:pyramid'); await page.waitForTimeout(300);
    const row = await id('catalog-item').first().innerText(); ok('filtros por continente, país e tipologia', /Egito · Pirâmide/.test(row), row.replace('\n', ' · '));
    await id('catalog-continent').selectOption(''); await id('catalog-type').selectOption(''); await page.waitForTimeout(200);
    await id('featured-teatro-amazonas').click(); await ready(p, 'teatro');
    ok('escolher destino já gera', /Teatro Amazonas/.test(await id('stats').innerText()));
    await p.overflow('catálogo'); await page.screenshot({ path: `${shots}/v21-desktop-ui.png` }); await page.screenshot({ path: `${shots}/v21-teatro-entorno.png` });
    // Arrastar gira sem selecionar; clicar seleciona e aproxima.
    const r = await id('preview').boundingBox(), hint = await id('selection').innerText(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 60, cy + 10, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
    ok('arrasto não seleciona', (await id('selection').innerText()) === hint && !(await id('focus-structure').count())); await id('view-all').click(); await page.waitForTimeout(1100);
    let hit = false;
    for (const [fx, fy] of [[0.72, 0.42], [0.76, 0.5], [0.7, 0.36], [0.3, 0.4], [0.8, 0.6], [0.25, 0.6]]) { const before = await id('preview').screenshot(); await page.mouse.click(r.x + r.width * fx, r.y + r.height * fy); await page.waitForTimeout(1400); if (await id('focus-structure').count()) { hit = !before.equals(await id('preview').screenshot()) && !/Teatro/.test(await id('selection').innerText()); if (hit) break; await page.keyboard.press('Escape'); await page.waitForTimeout(1100); } }
    ok('clique num prédio seleciona e aproxima', hit, await id('selection').innerText()); await page.screenshot({ path: `${shots}/v21-foco-estrutura.png` });
    await page.keyboard.press('Escape'); await page.waitForTimeout(1100); ok('Esc volta ao geral', !(await id('focus-structure').count()));
    await p.done();
  },
  async solo() {
    const p = await open('v21solo', { width: 1440, height: 940 }), { page } = p, id = (x) => page.getByTestId(x);
    await id('catalog').waitFor(); await id('solo-monument').check(); await generate(p, 'teatro solo'); await page.screenshot({ path: `${shots}/v21-teatro-solo.png` });
    for (const f of ['stl', '3mf']) { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), id(`export-${f}`).click()]); ok(`solo: exportou ${f}`, d.suggestedFilename() === `teatro-amazonas-monumento.${f}`, d.suggestedFilename()); }
    await id('catalog-search').fill('taj mahal'); await id('catalog-item').first().click(); await ready(p, 'taj solo'); await page.screenshot({ path: `${shots}/v21-solo-taj.png` });
    await id('preset-veneza').click(); ok('solo sem destino explica o que falta', /catálogo/.test(await page.locator('.action [role=alert]').innerText()) && (await id('generate').isDisabled()));
    await p.done();
  },
  marcoTeatro: marco('teatro-amazonas', 'v21-teatro-amazonas'), marcoPonte: marco('ponte-rio-negro', 'v21-ponte-rio-negro'), marcoMercado: marco('mercado-adolpho-lisboa', 'v21-mercado-adolpho-lisboa'),
  // Teatro detalhado + fotos do Commons + paleta: capturas pedidas na entrega v2.
  async v2() {
    const p = await open('v2', { width: 1600, height: 950 }), { page } = p;
    await page.getByTestId('preset-teatro-amazonas').click(); await generate(p, 'v2');
    ok('v2: peças do monumento na legenda', (await page.locator('[data-testid^="layer-monument:"]').count()) >= 12);
    ok('v2: calçamento em duas cores', (await page.locator('[data-testid^="layer-paving:"]').count()) === 2);
    ok('v2: link externo do Google Earth', /^https:\/\/earth\.google\.com\/web\/@-3\.13/.test(await page.getByTestId('earth-link').getAttribute('href')));
    await page.getByTestId('side-photos').click();
    const thumbs = page.getByTestId('photo-thumbs').first().locator('button');
    await thumbs.first().waitFor({ timeout: 45000 });
    ok('v2: fotos livres encontradas', (await thumbs.count()) > 10, await page.getByTestId('photos-status').innerText());
    const front = page.locator('[data-testid=photo-thumbs] button[title*="Manaus, Brazil. 06"]').first();
    await ((await front.count()) ? front : thumbs.first()).click();
    ok('v2: crédito com licença', /CC|Public|PD/i.test(await page.getByTestId('photo-credit').first().innerText()), await page.getByTestId('photo-credit').first().innerText());
    const box = page.getByTestId('region').first(); await box.scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
    const drag = async (a, b, c, d) => { const r = await box.boundingBox(); await page.mouse.move(r.x + r.width * a, r.y + r.height * b); await page.mouse.down(); await page.mouse.move(r.x + r.width * c, r.y + r.height * d, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(900); };
    const sw = async () => page.getByTestId('palette').locator('button').evaluateAll((l) => l.map((x) => x.title));
    const all = await sw(); await drag(0.2, 0.5, 0.62, 0.72);
    const part = await sw(); ok('v2: paleta muda com a região', part.length > 1 && part.join() !== all.join(), part.join(' '));
    await page.getByTestId('palette').locator('button').first().click(); await page.getByTestId('part-colors').getByRole('button').first().click();
    ok('v2: cor aplicada à peça', (await page.getByTestId('part-colors').locator('input').evaluateAll((l) => l.map((x) => x.value))).includes((part[0] ?? '').slice(0, 7)));
    const [d] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByTestId('side-files').click(); await page.getByTestId('export-3mf').click(); })()]);
    await d.saveAs(`${shots}/v2-cores.3mf`); ok('v2: 3MF com a cor da foto', true, part[0]);
    await page.getByTestId('side-photos').click();
    await page.getByRole('button', { name: /Voltar às cores|Restore/ }).click();
    await page.getByTestId('focus').click(); await page.waitForTimeout(800); await page.locator('.report').evaluate((e) => e.scrollTo(0, 0)); await page.waitForTimeout(500);
    await p.overflow('v2'); await page.screenshot({ path: `${shots}/v2-desktop-teatro.png` });
    // Close-up: aproxima com a roda do mouse e captura só a cena.
    const pv = page.getByTestId('preview'), r = await pv.boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(200); }
    await page.waitForTimeout(800); await pv.screenshot({ path: `${shots}/v2-closeup-teatro.png` });
    await p.done();
  },
  // Modelo de profundidade real, do download à exportação; e o erro quando o download falha.
  async relevo() {
    const p = await open('relevo', { width: 1440, height: 900 }), { page } = p;
    await page.getByTestId('side-photos').click(); await page.getByTestId('photo-thumbs').first().locator('button').first().waitFor({ timeout: 45000 });
    const front = page.locator('[data-testid=photo-thumbs] button[title*="Manaus, Brazil. 06"]').first();
    await ((await front.count()) ? front : page.getByTestId('photo-thumbs').first().locator('button').first()).click();
    await page.getByTestId('side-relief').click();
    // Só a fachada do pórtico, sem céu nem rua.
    const box = page.locator('[data-testid=region]:visible'); await box.scrollIntoViewIfNeeded(); await page.waitForTimeout(1200);
    const r = await box.boundingBox(); await page.mouse.move(r.x + r.width * 0.33, r.y + r.height * 0.15); await page.mouse.down(); await page.mouse.move(r.x + r.width * 0.86, r.y + r.height * 0.68, { steps: 4 }); await page.mouse.up();
    await page.getByTestId('depth-run').click();
    await page.getByTestId('relief-gate').or(page.getByTestId('relief-error')).waitFor({ timeout: 90000 });
    ok('relevo: aprovado', /Aprovada/.test(await page.getByTestId('relief-gate').innerText().catch(() => '')), await page.getByTestId('relief-error').innerText({ timeout: 300 }).catch(() => ''));
    await page.getByTestId('relief-depthMm').fill('8'); await page.waitForTimeout(2500); await p.shot('foto');
    for (const f of ['stl', '3mf']) { const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId(`relief-export-${f}`).click()]); await d.saveAs(`${shots}/${d.suggestedFilename()}`); ok(`relevo: exportou ${f}`, true, d.suggestedFilename()); }
    await p.done();
  },
  async relevoErro() {
    const p = await open('relevoErro', { width: 1440, height: 900 }), { page } = p;
    await page.context().route(/huggingface|hf\.co/, (r) => r.abort());
    await page.getByTestId('side-photos').click();
    await page.getByTestId('photo-upload').setInputFiles({ name: 'minha.png', mimeType: 'image/png', buffer: await page.screenshot() });
    await page.getByTestId('side-relief').click(); await page.getByTestId('depth-run').click();
    const e = page.getByTestId('relief-error'); await e.waitFor({ timeout: 60000 });
    ok('relevo: falha de rede tem mensagem clara', /baixar o modelo/.test(await e.innerText()), (await e.innerText()).slice(0, 140)); await page.context().close();
  },
  // Gemini simulado: confere pedido, chave só no cabeçalho, revisão e inserção; nenhuma chave real é usada.
  async ia() {
    const p = await open('ia', { width: 1440, height: 900 }), { page } = p, seen = [];
    await page.context().route(/generativelanguage\.googleapis\.com/, (r) => { const q = r.request(); seen.push({ url: q.url(), key: q.headers()['x-goog-api-key'], body: q.postDataJSON() });
      return r.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ name: 'Igreja Teste', typology: 'church', widthM: 18, depthM: 40, wallHeightM: 14, floors: 2, windows: 'arched', roof: { type: 'gabled', heightM: 6 }, palette: { wall: 'yellow', roof: '#aa4433' }, volumes: [{ shape: 'box', x: 17, y: 0, widthM: 6, heightM: 30, roof: 'pyramidal', roofHeightM: 8 }] }) }] } }] } }); });
    await page.getByTestId('side-photos').click(); await page.getByTestId('photo-upload').setInputFiles({ name: 'minha.png', mimeType: 'image/png', buffer: await page.screenshot() });
    await page.getByTestId('side-ai').click();
    await page.getByTestId('key-gemini').fill('CHAVE-DE-TESTE'); await page.getByTestId('key-gemini-save').click();
    ok('ia: chave só no localStorage', (await page.evaluate(() => localStorage.getItem('cf-key-gemini'))) === 'CHAVE-DE-TESTE');
    await page.locator('[data-testid=photo-thumbs]:visible button').first().click(); await page.getByTestId('ai-run').click();
    await page.getByTestId('ai-msg').waitFor();
    ok('ia: pedido com foto e chave no cabeçalho', seen.length === 1 && seen[0].key === 'CHAVE-DE-TESTE' && !seen[0].url.includes('CHAVE') && seen[0].body.contents[0].parts[0].inlineData.data.length > 1000);
    ok('ia: JSON revisável', /Igreja Teste/.test(await page.getByTestId('spec-json').inputValue()));
    await page.getByTestId('spec-insert').click(); await page.getByTestId('tab-model').and(page.locator('[aria-selected=true]')).waitFor({ timeout: 100000 }); await page.waitForTimeout(1200);
    ok('ia: monumento inserido', (await page.getByTestId('layer-monument:wall').count()) === 1); await page.getByTestId('focus').click(); await page.waitForTimeout(700); await p.shot('modelo');
    await page.getByTestId('key-gemini-clear').click(); ok('ia: botão limpar remove a chave', (await page.evaluate(() => localStorage.getItem('cf-key-gemini'))) === null);
    await p.done();
  },
  teatro: preset('teatro-amazonas', true), veneza: preset('veneza'), machu: preset('machu-picchu'), eiffel: preset('torre-eiffel'), coliseu: preset('coliseu'), manhattan: preset('manhattan'), santorini: preset('santorini'), rio: preset('rio'),
};
const names = args.length ? args : ['interface', 'celular', 'teatro', 'machu', 'veneza'];
const res = await Promise.allSettled(names.map((n) => S[n]()));
res.forEach((r, i) => r.status === 'rejected' && ok(names[i], false, String(r.reason).slice(0, 400)));
await browser.close();
console.log(failed ? `${failed} falha(s)` : 'tudo certo');
process.exit(failed ? 1 : 0);
