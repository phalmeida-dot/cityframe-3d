/* CityFrame 3D · service worker da versão protegida por senha.
   Mantém o comportamento de atualização do app (mensagens 'version' e 'skipWaiting', cache cf3d-VERSÃO-DATA)
   e descriptografa os arquivos do app sob demanda, só depois que a senha foi conferida. */
const VERSION = 'cf3d-2.29-2026-12-31'; // preenchido a partir de src/version.ts
const CFG = {"salt": "+wgjIEhn/lY9KONrEtYRfQ==", "iter": 600000, "ver": {"iv": "CkMLlwl9dB6JxXUw", "dados": "JEbIm+90HpmSR0QY06pGY//xHkac+/YjNfyUnw=="}, "arquivos": ["assets/CatalogPanel-DL2zghOq.js", "assets/MapPanel-Bp8PX4d-.css", "assets/MapPanel-CIWR_6on.js", "assets/Preview3D-CwR5nShc.js", "assets/__vite-browser-external-BqP9UaEm.js", "assets/catalog-D7V8s76Q.js", "assets/depth.worker-0gkiHQ3U.js", "assets/esm-Bcxf2TH6.js", "assets/esm-D8ZhlN4f.js", "assets/index-BVf1BBqr.js", "assets/index-CyqKwY-0.css", "assets/manifold-BjgfFrW-.wasm", "assets/maplibre-gl-worker-BPA7b1nu.js", "assets/model.worker-C_VGsf84.js", "assets/ort-wasm-simd-threaded.asyncify-DXIbolS2.mjs", "assets/web-B7KoPBOY.js", "assets/web-CiJGkCT7.js", "index.html"]}; // salt, iterações, verificador e lista de arquivos cifrados
const BASE = new URL('./', self.location.href).pathname;
const SHELL_CLARO = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
const ENC = new Set(CFG.arquivos);
// biblioteca pública do onnxruntime, publicada em claro: servida diretamente (rede), sem descriptografia
const isClearWasm = (rel) => /(^|\/)ort-wasm-simd-threaded[^/]*\.wasm$/.test(rel);

const TYPES = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wasm: 'application/wasm', html: 'text/html; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', map: 'application/json', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', onnx: 'application/octet-stream', bin: 'application/octet-stream', glb: 'model/gltf-binary', stl: 'model/stl', hdr: 'application/octet-stream', ktx2: 'image/ktx2', xml: 'application/xml', pdf: 'application/pdf', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav' };
const typeOf = (p) => { const m = /\.([a-z0-9]+)$/i.exec(p); return (m && TYPES[m[1].toLowerCase()]) || 'application/octet-stream'; };
const b64d = (s) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

// ---- chave (só em memória do SW, ou no IndexedDB se "Lembrar neste aparelho") ----
let memKey = null; // CryptoKey
let memKeyId = null;
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('cf3d-protecao', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('chaves');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function idbGet(k) {
  return db().then((d) => new Promise((res, rej) => { const t = d.transaction('chaves').objectStore('chaves').get(k); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); })).catch(() => undefined);
}
const keyId = (raw) => Array.from(new Uint8Array(raw).slice(0, 6)).join(',');
async function importKey(raw) { return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); }
async function verifyRaw(raw) {
  try {
    const k = await importKey(raw);
    const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(CFG.ver.iv) }, k, b64d(CFG.ver.dados));
    return new TextDecoder().decode(p) === 'cityframe-ok';
  } catch (e) { return false; }
}
async function currentKey() {
  if (memKey) return memKey;
  const saved = await idbGet('chave');
  if (!saved) return null;
  const raw = saved instanceof ArrayBuffer ? saved : (saved.buffer ? saved.buffer.slice(saved.byteOffset, saved.byteOffset + saved.byteLength) : saved);
  if (!(await verifyRaw(raw))) return null;
  memKey = await importKey(raw); memKeyId = keyId(raw);
  return memKey;
}

// ---- cache de arquivos CIFRADOS (nunca guarda conteúdo em claro) ----
async function fetchEncrypted(rel) {
  const url = BASE + (rel === 'index.html' ? '__cf3d-index' : rel);
  let cache = null;
  try { cache = await caches.open(VERSION); const hit = await cache.match(url); if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); if (b.length > 16 && b[0] === 67 && b[1] === 70 && b[2] === 51 && b[3] === 69) return b; await cache.delete(url).catch(() => undefined); } } catch (e) {}
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('não encontrado');
  const buf = await res.arrayBuffer();
  if (cache) { try { await cache.put(url, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } })); } catch (e) {} }
  return new Uint8Array(buf);
}
async function decryptFile(rel, key) {
  const blob = await fetchEncrypted(rel);
  if (blob.length < 13 || blob[0] !== 67 || blob[1] !== 70 || blob[2] !== 51 || blob[3] !== 69) throw new Error('formato');
  const iv = blob.slice(4, 16);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, blob.slice(16));
}
const plainCache = new Map(); // em memória apenas
async function plainFile(rel, key) {
  const id = memKeyId + '|' + rel;
  if (!plainCache.has(id)) {
    const p = decryptFile(rel, key).catch((e) => { plainCache.delete(id); throw e; });
    plainCache.set(id, p);
    if (plainCache.size > 40) plainCache.delete(plainCache.keys().next().value);
  }
  return (await plainCache.get(id)).slice(0);
}

function relOf(url) {
  let p = decodeURIComponent(url.pathname);
  if (!p.startsWith(BASE)) return null;
  p = p.slice(BASE.length);
  if (p === '' || p.endsWith('/')) p += 'index.html';
  return p;
}
function denied() { return new Response('Acesso protegido por senha.', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }); }
function gateResponse() {
  return fetch(BASE + 'index.html', { cache: 'no-cache' }).then((r) => new Response(r.body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'X-CF3D': 'gate' } }));
}
async function appIndex(key) {
  const body = await plainFile('index.html', key);
  return new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'X-CF3D': 'app' } });
}
async function servePlain(req, rel, key) {
  let body;
  try { body = await plainFile(rel, key); } catch (e) { return new Response('Não encontrado', { status: 404 }); }
  const type = typeOf(rel);
  const range = req.headers.get('range');
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (m) {
    const size = body.byteLength;
    let start = m[1] === '' ? null : Number(m[1]);
    let end = m[2] === '' ? null : Number(m[2]);
    if (start === null) { start = Math.max(0, size - (end || 0)); end = size - 1; } else if (end === null || end >= size) end = size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size } });
    return new Response(body.slice(start, end + 1), { status: 206, headers: { 'content-type': type, 'content-range': 'bytes ' + start + '-' + end + '/' + size, 'accept-ranges': 'bytes', 'cache-control': 'no-store' } });
  }
  return new Response(body, { status: 200, headers: { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store' } });
}

self.addEventListener('install', (e) => {
  // Pré-carrega só arquivos em claro. Sem skipWaiting aqui: a página avisa que há versão nova e só troca quando a pessoa aceita.
  // Limpa já na instalação qualquer cache antigo (inclusive o da mesma versão, que guardava o app em claro).
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))).then(() => caches.open(VERSION)).then((c) => Promise.all(SHELL_CLARO.map((u) => c.add(u).catch(() => undefined)))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Apaga todos os caches antigos, inclusive os que guardavam o app em claro.
    const ks = await caches.keys();
    await Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    // Entradas da versão antiga em claro têm o mesmo nome de cache: descarta tudo que não seja arquivo cifrado ou arquivo em claro permitido.
    try {
      const c = await caches.open(VERSION);
      for (const q of await c.keys()) {
        const rel = relOf(new URL(q.url));
        if (rel && (ENC.has(rel) || rel === '__cf3d-index')) {
          const r = await c.match(q); const b = new Uint8Array(await r.arrayBuffer());
          if (!(b.length > 16 && b[0] === 67 && b[1] === 70 && b[2] === 51 && b[3] === 69)) await c.delete(q);
        } else if (rel && !(rel === 'index.html' || rel === 'manifest.webmanifest' || rel === 'favicon.svg' || rel.startsWith('icons/'))) {
          await c.delete(q);
        }
      }
    } catch (err) {}
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => {
  const d = e.data;
  if (d === 'skipWaiting') { self.skipWaiting(); return; }
  if (d === 'version' && e.ports[0]) { e.ports[0].postMessage(VERSION); return; }
  if (d === 'cf3d-protegido' && e.ports[0]) { e.ports[0].postMessage('cf3d-protegido'); return; }
  if (d && d.tipo === 'cf3d-chave' && e.ports[0]) {
    const port = e.ports[0];
    e.waitUntil((async () => {
      const raw = d.chave instanceof ArrayBuffer ? d.chave : d.chave.buffer.slice(d.chave.byteOffset, d.chave.byteOffset + d.chave.byteLength);
      if (!(await verifyRaw(raw))) { port.postMessage('erro'); return; }
      memKey = await importKey(raw); memKeyId = keyId(raw);
      port.postMessage('ok');
    })());
    return;
  }
  if (d === 'cf3d-bloquear') { memKey = null; memKeyId = null; plainCache.clear(); }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' && req.method !== 'HEAD') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // mapas OSM, relevo, Wikimedia etc.: sempre rede
  const rel = relOf(url);
  if (rel === null) return;

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      if (rel === 'index.html') {
        const key = await currentKey();
        if (key) { try { return await appIndex(key); } catch (err) {} }
      }
      try { return await gateResponse(); } catch (err) { const c = await caches.match('./index.html'); return c || Response.error(); }
    })());
    return;
  }

  if (rel === 'index.html') {
    if (req.headers.get('x-cf3d-app') === '1') {
      e.respondWith((async () => { const key = await currentKey(); if (!key) return gateResponse(); try { return await appIndex(key); } catch (err) { return denied(); } })());
    } else {
      e.respondWith(gateResponse().catch(() => caches.match('./index.html')));
    }
    return;
  }

  if (ENC.has(rel)) {
    e.respondWith((async () => {
      const key = await currentKey();
      if (!key) return denied();
      return servePlain(req, rel, key);
    })());
    return;
  }

  if (isClearWasm(rel)) { e.respondWith(fetch(req)); return; }

  // arquivos em claro (ícones, manifest, favicon): rede primeiro, cache como reserva
  const isHtml = (res) => (res.headers.get('content-type') || '').includes('text/html');
  e.respondWith(fetch(req).then((res) => {
    if (res.ok && !isHtml(res)) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => undefined); }
    return res;
  }).catch(() => caches.match(req)));
});
