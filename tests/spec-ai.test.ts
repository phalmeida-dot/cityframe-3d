import { describe, expect, it } from 'vitest';
import { askGemini, geminiBody, GEMINI_MODELS } from '../src/core/gemini';
import { LIBRARY } from '../src/core/monument/library';
import { extractJson, normalizeSpec, SPEC_SCHEMA, SpecError } from '../src/core/monument/spec';

describe('parser da spec de IA', () => {
  it('a spec da biblioteca passa sem correções', () => {
    const { spec, fixes } = normalizeSpec(structuredClone(LIBRARY[0].spec));
    expect(fixes).toEqual([]); expect(spec).toEqual(LIBRARY[0].spec);
  });
  it('aceita cercas, texto em volta, comentários e vírgulas sobrando, sem mexer dentro de strings', () => {
    const t = 'Aqui está:\n```json\n{"name": "Igreja // da, } Sé", /* nota */ "widthM": "18,5 m", "depthM": 30, // fundo\n "wallHeightM": 12, "floors": 2,}\n```\nEspero ter ajudado {fim}';
    const { spec } = normalizeSpec(t);
    expect(spec.name).toBe('Igreja // da, } Sé'); expect(spec.widthM).toBe(18.5); expect(spec.depthM).toBe(30);
  });
  it('limita valores absurdos, traduz sinônimos e relata o que mudou', () => {
    const { spec, fixes } = normalizeSpec({ widthM: 99999, depthM: -4, wallHeightM: 'alto', floors: 3.4, plan: 'circle', windows: 'bay', roof: { type: 'hip', heightM: 3 }, portico: { present: true, widthM: 5000, columns: 500, pediment: 'curved' }, dome: { present: false }, palette: { wall: 'pink', trim: 'xyz' } });
    expect(spec).toMatchObject({ widthM: 400, depthM: 3, wallHeightM: 12, floors: 3, plan: 'ellipse', windows: 'rect', roof: { type: 'hipped' }, dome: null });
    expect(spec.portico).toMatchObject({ widthM: 400, columns: 24, pediment: 'arched' });
    expect(spec.palette.wall).toBe('#ffc0cb');
    for (const k of ['widthM', 'depthM', 'wallHeightM', 'windows', 'palette.trim']) expect(fixes.some((f) => f.startsWith(k))).toBe(true);
  });
  it('envelope, lista e volumes inválidos', () => {
    expect(normalizeSpec([{ monument: { name: 'A', widthM: 10 } }]).spec.name).toBe('A');
    const v = normalizeSpec({ volumes: ['x', { shape: 'round', x: 5, y: 0, widthM: 4, heightM: 20, roof: 'cone' }, ...Array(60).fill({ widthM: 2 })] }).spec.volumes;
    expect(v[0]).toMatchObject({ shape: 'cylinder', roof: 'pyramidal', depthM: 4 }); expect(v).toHaveLength(24);
  });
  it('erros claros para texto sem JSON, truncado ou malformado', () => {
    expect(() => extractJson('não sei')).toThrow('NO_JSON');
    expect(() => extractJson('{"a": {"b": 1}')).toThrow('TRUNCATED');
    expect(() => extractJson('{"a": }')).toThrow(SpecError);
    expect(() => normalizeSpec(42)).toThrow('NOT_OBJECT');
  });
});

describe('chamada ao Gemini', () => {
  const img = [{ mime: 'image/jpeg', base64: 'AAAA' }];
  const res = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
  const good = { candidates: [{ content: { parts: [{ thought: true, text: 'pensando' }, { text: '{"name":' }, { text: '"X"}' }] } }] };
  it('pede JSON com esquema e envia as fotos', () => {
    const b = geminiBody('p', img);
    expect(b.generationConfig).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: SPEC_SCHEMA });
    expect(b.contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } });
  });
  it('troca de modelo em 404/429 e manda a chave só no cabeçalho', async () => {
    const urls: string[] = [];
    const r = await askGemini(async (u, i) => { urls.push(u); expect(i.headers['x-goog-api-key']).toBe('CHAVE'); expect(i.body).not.toContain('CHAVE'); return urls.length === 1 ? res(404, { error: { message: 'not found' } }) : urls.length === 2 ? res(429, {}) : res(200, good); }, ' CHAVE ', 'p', img);
    expect(r).toEqual({ text: '{"name":"X"}', model: GEMINI_MODELS[2] });
    expect(urls.join()).not.toContain('CHAVE');
  });
  it('chave recusada para na hora e não aparece na mensagem', async () => {
    let n = 0;
    const e = await askGemini(async () => { n++; return res(400, { error: { message: 'API key not valid: CHAVE' } }); }, 'CHAVE', 'p', img).catch((x) => x);
    expect(e.code).toBe('key'); expect(e.message).not.toContain('CHAVE'); expect(n).toBe(1);
  });
  it('bloqueio, resposta vazia e queda de rede têm códigos próprios', async () => {
    await expect(askGemini(async () => res(200, { promptFeedback: { blockReason: 'SAFETY' } }), 'k', 'p', img)).rejects.toMatchObject({ code: 'blocked' });
    await expect(askGemini(async () => res(200, { candidates: [{}] }), 'k', 'p', img)).rejects.toMatchObject({ code: 'empty' });
    await expect(askGemini(async () => { throw new Error('offline'); }, 'k', 'p', img)).rejects.toMatchObject({ code: 'network' });
    await expect(askGemini(async () => res(200, good), '', 'p', img)).rejects.toMatchObject({ code: 'key' });
  });
});
