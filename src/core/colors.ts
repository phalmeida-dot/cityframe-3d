import type { Tags } from './types';

const CSS = 'aliceblue:f0f8ff,antiquewhite:faebd7,aqua:00ffff,aquamarine:7fffd4,azure:f0ffff,beige:f5f5dc,bisque:ffe4c4,black:000000,blanchedalmond:ffebcd,blue:0000ff,blueviolet:8a2be2,brown:a52a2a,burlywood:deb887,cadetblue:5f9ea0,chartreuse:7fff00,chocolate:d2691e,coral:ff7f50,cornflowerblue:6495ed,cornsilk:fff8dc,crimson:dc143c,cyan:00ffff,darkblue:00008b,darkcyan:008b8b,darkgoldenrod:b8860b,darkgray:a9a9a9,darkgreen:006400,darkkhaki:bdb76b,darkmagenta:8b008b,darkolivegreen:556b2f,darkorange:ff8c00,darkorchid:9932cc,darkred:8b0000,darksalmon:e9967a,darkseagreen:8fbc8f,darkslateblue:483d8b,darkslategray:2f4f4f,darkturquoise:00ced1,darkviolet:9400d3,deeppink:ff1493,deepskyblue:00bfff,dimgray:696969,dodgerblue:1e90ff,firebrick:b22222,floralwhite:fffaf0,forestgreen:228b22,fuchsia:ff00ff,gainsboro:dcdcdc,ghostwhite:f8f8ff,gold:ffd700,goldenrod:daa520,gray:808080,green:008000,greenyellow:adff2f,honeydew:f0fff0,hotpink:ff69b4,indianred:cd5c5c,indigo:4b0082,ivory:fffff0,khaki:f0e68c,lavender:e6e6fa,lavenderblush:fff0f5,lawngreen:7cfc00,lemonchiffon:fffacd,lightblue:add8e6,lightcoral:f08080,lightcyan:e0ffff,lightgoldenrodyellow:fafad2,lightgray:d3d3d3,lightgreen:90ee90,lightpink:ffb6c1,lightsalmon:ffa07a,lightseagreen:20b2aa,lightskyblue:87cefa,lightslategray:778899,lightsteelblue:b0c4de,lightyellow:ffffe0,lime:00ff00,limegreen:32cd32,linen:faf0e6,magenta:ff00ff,maroon:800000,mediumaquamarine:66cdaa,mediumblue:0000cd,mediumorchid:ba55d3,mediumpurple:9370db,mediumseagreen:3cb371,mediumslateblue:7b68ee,mediumspringgreen:00fa9a,mediumturquoise:48d1cc,mediumvioletred:c71585,midnightblue:191970,mintcream:f5fffa,mistyrose:ffe4e1,moccasin:ffe4b5,navajowhite:ffdead,navy:000080,oldlace:fdf5e6,olive:808000,olivedrab:6b8e23,orange:ffa500,orangered:ff4500,orchid:da70d6,palegoldenrod:eee8aa,palegreen:98fb98,paleturquoise:afeeee,palevioletred:db7093,papayawhip:ffefd5,peachpuff:ffdab9,peru:cd853f,pink:ffc0cb,plum:dda0dd,powderblue:b0e0e6,purple:800080,rebeccapurple:663399,red:ff0000,rosybrown:bc8f8f,royalblue:4169e1,saddlebrown:8b4513,salmon:fa8072,sandybrown:f4a460,seagreen:2e8b57,seashell:fff5ee,sienna:a0522d,silver:c0c0c0,skyblue:87ceeb,slateblue:6a5acd,slategray:708090,snow:fffafa,springgreen:00ff7f,steelblue:4682b4,tan:d2b48c,teal:008080,thistle:d8bfd8,tomato:ff6347,turquoise:40e0d0,violet:ee82ee,wheat:f5deb3,white:ffffff,whitesmoke:f5f5f5,yellow:ffff00,yellowgreen:9acd32';
// Nomes fora do CSS que aparecem no OSM; "sand", "terracotta" etc. seguem o tom usual em fachadas.
const EXTRA = 'sand:d8c69a,sandstone:d2b48c,terracotta:c8694b,terracota:c8694b,cream:f3e9cf,creme:f3e9cf,crema:f3e9cf,ochre:cc8b3c,ocher:cc8b3c,ocre:cc8b3c,brick:a5553f,redbrick:a5432f,brickred:a5432f,rust:a6532c,copper:b87333,bronze:8c6b3f,offwhite:f4f1e8,charcoal:3d4246,anthracite:3a3f44,anthrazit:3a3f44,mustard:d1a530,peach:f6c7a4,apricot:f3bd8b,rose:e3a4a4,burgundy:7a1f2f,stone:bdb3a2,concrete:b5b3ae,cement:b0aeaa,wood:9b7653,natural:cdbfa5,transparent:c9d6dc,glass:9db8c7,lightbrown:b98f66,darkbrown:5b3a22,'
  + 'branco:ffffff,preto:000000,vermelho:d0312d,azul:2f5fb0,verde:3f8a4e,amarelo:f2cf4a,amarela:f2cf4a,cinza:808080,marrom:7b4a2b,rosa:eaa6a6,laranja:f08c2e,bege:e9dcc0,areia:d8c69a,'
  + 'blanco:ffffff,negro:000000,rojo:d0312d,amarillo:f2cf4a,gris:808080,marron:7b4a2b,naranja:f08c2e,arena:d8c69a,'
  + 'bianco:ffffff,nero:000000,rosso:d0312d,blu:2f5fb0,giallo:f2cf4a,grigio:808080,marrone:7b4a2b,arancione:f08c2e,sabbia:d8c69a,'
  + 'blanc:ffffff,noir:000000,rouge:d0312d,bleu:2f5fb0,vert:3f8a4e,jaune:f2cf4a,brun:7b4a2b,sable:d8c69a,'
  + 'weiss:ffffff,weiß:ffffff,schwarz:000000,rot:d0312d,blau:2f5fb0,grün:3f8a4e,gruen:3f8a4e,gelb:f2cf4a,grau:808080,braun:7b4a2b';
const NAMES = new Map([...CSS.split(','), ...EXTRA.split(',')].map((e) => { const [k, v] = e.split(':'); return [k, `#${v}`] as const; }));

const hex2 = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
export const toHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
export const toRgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];

/** Cor de tag do OSM (hex com ou sem #, rgb(), nomes CSS e nomes comuns) → "#rrggbb", ou null se não for reconhecida. */
export function parseColor(v: string | undefined | null): string | null {
  if (!v) return null;
  const s = v.trim().toLowerCase().split(/[;|]/)[0].trim();
  const h = /^#?([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/.exec(s);
  if (h && (s[0] === '#' || h[1].length >= 6)) {
    const x = h[1].length < 6 ? [...h[1].slice(0, 3)].map((c) => c + c).join('') : h[1].slice(0, 6);
    return `#${x}`;
  }
  const f = /^rgba?\(\s*([\d.]+)(%?)[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?/.exec(s);
  if (f) { const k = f[2] ? 2.55 : 1; return toHex(+f[1] * k, +f[3] * k, +f[4] * k); }
  for (const part of [s, s.split(/[,/]/)[0]]) {
    const n = part.replace(/[\s_-]+/g, '').replace(/grey/g, 'gray').replace(/colou?red$/, '');
    const hit = NAMES.get(n);
    if (hit) return hit;
    // "light red", "dark_beige"… sem entrada própria: clareia ou escurece a cor base.
    const m = /^(light|pale|dark|deep)(.+)$/.exec(n), base = m && NAMES.get(m[2]);
    if (base) { const t = m[1] === 'light' || m[1] === 'pale' ? 255 : 0; return toHex(...(toRgb(base).map((c) => c + (t - c) * 0.4) as [number, number, number])); }
  }
  return null;
}

const MATERIAL: Record<string, string> = {
  brick: '#a5553f', bricks: '#a5553f', stone: '#bdb3a2', sandstone: '#d2b48c', limestone: '#dcd3bd', marble: '#ece8e1', travertine: '#ddd0b4', granite: '#a39c97', concrete: '#b5b3ae',
  reinforced_concrete: '#b5b3ae', cement_block: '#b0aeaa', glass: '#9db8c7', mirror: '#a9c0cc', wood: '#9b7653', timber_framing: '#cbb592', plaster: '#e8dfcf', stucco: '#e8dfcf', metal: '#9aa3a9',
  steel: '#8f989e', aluminium: '#b9c0c4', plastic: '#d9dbdc', vinyl: '#e6e4dd', adobe: '#c39a6b', mud: '#b08a5e', clay: '#c8694b', rammed_earth: '#b98f66', masonry: '#bdb3a2', copper: '#b87333', bronze: '#8c6b3f',
};
const ROOF_MATERIAL: Record<string, string> = {
  ...MATERIAL, roof_tiles: '#b5583c', tile: '#b5583c', tiles: '#b5583c', slate: '#5a646c', copper: '#6fa58f', tar_paper: '#4b4d4f', asphalt: '#4b4d4f', asphalt_shingle: '#5c5a57', bitumen: '#4b4d4f',
  gravel: '#a8a398', eternit: '#9b9d9c', zinc: '#8e979c', tin: '#a3aaae', thatch: '#a68a55', reed: '#a68a55', grass: '#6c9f58', solar_panels: '#2d3a52', gold: '#d4a83a',
};
export interface BuildingColors { wall: string | null; roof: string | null }
/** Cor explícita vence material; o que faltar numa building:part é herdado do contorno. */
export function buildingColors(t: Tags, parent?: Tags): BuildingColors {
  const pick = (tags: Tags | undefined, kind: 'building' | 'roof') => {
    if (!tags) return null;
    const own = parseColor(tags[`${kind}:colour`] ?? tags[`${kind}:color`] ?? (kind === 'building' ? tags['building:facade:colour'] : undefined));
    if (own) return own;
    const m = (tags[`${kind}:material`] ?? (kind === 'building' ? tags['building:facade:material'] : undefined))?.toLowerCase().split(';')[0].trim();
    return m ? (kind === 'roof' ? ROOF_MATERIAL : MATERIAL)[m] ?? null : null;
  };
  return { wall: pick(t, 'building') ?? pick(parent, 'building'), roof: pick(t, 'roof') ?? pick(parent, 'roof') };
}

export function toLab(hex: string): [number, number, number] {
  const [r, g, b] = toRgb(hex).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export const deltaE = (a: string, b: string) => { const p = toLab(a), q = toLab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

/** Reduz as cores da cidade a poucos filamentos: tons próximos se fundem, os de maior área mandam. */
export function reduceColors(weight: Map<string, number>, max: number, base: string): Map<string, string> {
  const out = new Map<string, string>(), kept: string[] = [];
  for (const [c] of [...weight].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
    const all = [base, ...kept], near = all.reduce((m, k) => (deltaE(k, c) < deltaE(m, c) ? k : m), all[0]);
    if (deltaE(near, c) < 8 || kept.length >= max) out.set(c, near); else { kept.push(c); out.set(c, c); }
  }
  return out;
}
