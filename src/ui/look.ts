import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Aparência do preview (v2.4): só o que se vê na tela. Nada daqui toca a geometria exportada; as malhas são
 * copiadas com normais suavizadas nas curvas e vivas nas quinas, e a cor de cada peça continua a do 3MF.
 */
interface Finish { rough: number; metal: number; env: number; /** Amplitude do matiz por elemento e tamanho do grão (mm). */ tone: number; grain: number; kind?: 'grass' | 'water' | 'stone' }
const STONE: Finish = { rough: 0.86, metal: 0, env: 0.55, tone: 0.075, grain: 1.6, kind: 'stone' };
const FINISH: Record<string, Finish> = {
  wall: STONE, stone: { ...STONE, rough: 0.92, tone: 0.1 }, base: { ...STONE, tone: 0.09, grain: 2.2 }, trim: { ...STONE, rough: 0.7, tone: 0.045 }, drum: STONE, deck: { ...STONE, rough: 0.9 }, road: { ...STONE, rough: 0.94, tone: 0.08 }, accent: { ...STONE, rough: 0.6, tone: 0.05 },
  roof: { rough: 0.74, metal: 0, env: 0.6, tone: 0.13, grain: 1.3 }, dome: { rough: 0.46, metal: 0.25, env: 0.9, tone: 0.07, grain: 2.4 }, domeAccent: { rough: 0.4, metal: 0.1, env: 0.9, tone: 0.05, grain: 1.5 }, domeDetail: { rough: 0.4, metal: 0.1, env: 0.9, tone: 0.05, grain: 1.5 },
  metal: { rough: 0.42, metal: 0.55, env: 1, tone: 0.07, grain: 2 }, cable: { rough: 0.38, metal: 0.45, env: 1, tone: 0, grain: 1 }, gold: { rough: 0.27, metal: 0.85, env: 1.35, tone: 0.03, grain: 2 }, glass: { rough: 0.12, metal: 0.15, env: 1.5, tone: 0.09, grain: 3 },
  lawn: { rough: 1, metal: 0, env: 0.4, tone: 0.2, grain: 0.9, kind: 'grass' }, river: { rough: 0.09, metal: 0.1, env: 1.3, tone: 0.06, grain: 7, kind: 'water' },
};
const LAYER: Record<string, Finish> = {
  water: FINISH.river, green: FINISH.lawn, frame: { rough: 0.38, metal: 0.1, env: 0.9, tone: 0.03, grain: 9 }, text: { rough: 0.3, metal: 0.8, env: 1.3, tone: 0, grain: 1 }, paving: { ...STONE, rough: 0.9, tone: 0.09, grain: 2.6 }, terrain: { ...STONE, rough: 1, tone: 0.1, grain: 1.2 }, roads: FINISH.road, buildings: { ...STONE, tone: 0.06 },
};
/** `key` é a chave da camada ("monument:roof", "frame"…). */
const finishOf = (id: string, key: string): Finish => (id === 'monument' ? FINISH[key.split(':').pop()!] : undefined) ?? LAYER[id] ?? STONE;

const NOISE = `
varying vec3 vCf;
float cfH(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cfN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(cfH(i), cfH(i + vec3(1,0,0)), f.x), mix(cfH(i + vec3(0,1,0)), cfH(i + vec3(1,1,0)), f.x), f.y), mix(mix(cfH(i + vec3(0,0,1)), cfH(i + vec3(1,0,1)), f.x), mix(cfH(i + vec3(0,1,1)), cfH(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
/** Material físico da peça, com variação tonal contínua no espaço (sem textura nem UV). */
export function pieceMaterial(id: string, key: string, color: string, plane: THREE.Plane | null): THREE.MeshStandardMaterial {
  const f = finishOf(id, key), m = new THREE.MeshStandardMaterial({ color, roughness: f.rough, metalness: f.metal, envMapIntensity: f.env, side: THREE.DoubleSide, shadowSide: THREE.BackSide, clippingPlanes: plane ? [plane] : [] });
  if (!f.tone) return m;
  const s = (1 / f.grain).toFixed(4), t = f.tone.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCf = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cfA = cfN(vCf * ${s}), cfB = cfN(vCf * ${s} * 3.7 + 11.), cfC = cfN(vCf * .045 + 5.);
        diffuseColor.rgb *= 1. + ${t} * (1.1 * (cfA - .5) + .8 * (cfB - .5) + 1.2 * (cfC - .5));
        ${f.kind === 'grass' ? 'diffuseColor.rgb *= mix(vec3(.86,.94,.78), vec3(1.12,1.07,.96), cfA);' : f.kind === 'stone' ? 'diffuseColor.rgb *= mix(vec3(.985,.99,1.01), vec3(1.015,1.005,.985), cfC);' : ''}`)
      .replace('#include <normal_fragment_maps>', f.kind === 'water' ? `#include <normal_fragment_maps>
        { vec2 q = vCf.xy; float e = .25, a = cfN(vec3(q * vec2(.35,.9), 1.)) + .5 * cfN(vec3(q * 1.7, 2.)), bx = cfN(vec3((q + vec2(e,0.)) * vec2(.35,.9), 1.)) + .5 * cfN(vec3((q + vec2(e,0.)) * 1.7, 2.)), by = cfN(vec3((q + vec2(0.,e)) * vec2(.35,.9), 1.)) + .5 * cfN(vec3((q + vec2(0.,e)) * 1.7, 2.));
          normal = normalize(normal + mat3(viewMatrix) * vec3(a - bx, a - by, 0.) * .42); }` : '#include <normal_fragment_maps>');
  };
  m.customProgramCacheKey = () => `cf24:${s}:${t}:${f.kind ?? ''}`;
  return m;
}

/** Cópia para a tela: normais suavizadas entre faces a menos de ~32°, vivas nas quinas. A ordem das faces é a da malha. */
export function creased(positions: Float32Array, indices: Uint32Array, limit = 0.848): THREE.BufferGeometry {
  const nf = indices.length / 3, nv = positions.length / 3, fn = new Float32Array(nf * 3), area = new Float32Array(nf), head = new Int32Array(nv).fill(-1), next = new Int32Array(nf * 3), P = new Float32Array(nf * 9), N = new Float32Array(nf * 9);
  for (let f = 0; f < nf; f++) {
    const a = indices[f * 3] * 3, b = indices[f * 3 + 1] * 3, c = indices[f * 3 + 2] * 3, ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2], vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1e-20;
    fn[f * 3] = x / l; fn[f * 3 + 1] = y / l; fn[f * 3 + 2] = z / l; area[f] = l;
    for (let e = 0; e < 3; e++) { const v = indices[f * 3 + e]; next[f * 3 + e] = head[v]; head[v] = f * 3 + e; for (let k = 0; k < 3; k++) P[(f * 3 + e) * 3 + k] = positions[v * 3 + k]; }
  }
  for (let c = 0; c < nf * 3; c++) {
    const f = (c / 3) | 0, x = fn[f * 3], y = fn[f * 3 + 1], z = fn[f * 3 + 2]; let nx = 0, ny = 0, nz = 0;
    for (let q = head[indices[c]]; q >= 0; q = next[q]) { const g = (q / 3) | 0, gx = fn[g * 3], gy = fn[g * 3 + 1], gz = fn[g * 3 + 2]; if (gx * x + gy * y + gz * z >= limit) { nx += gx * area[g]; ny += gy * area[g]; nz += gz * area[g]; } }
    const l = Math.hypot(nx, ny, nz) || 1; N[c * 3] = nx / l; N[c * 3 + 1] = ny / l; N[c * 3 + 2] = nz / l;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g;
}

export interface Stage { sun: THREE.DirectionalLight; /** Quadro leve, para o movimento. */ quick(cam: THREE.PerspectiveCamera): void; /** Quadro final, com oclusão de ambiente; usado quando a câmera para. */ fine(cam: THREE.PerspectiveCamera): void; size(w: number, h: number): void; /** Raio da oclusão conforme o tamanho da peça (mm). */ scale(diag: number): void; dispose(): void }
/** Luz de estúdio: ambiente difuso, sol quente com sombra suave e contraluz fria. A cena usa z para cima. */
export function stage(renderer: THREE.WebGLRenderer, scene: THREE.Scene, o: { light?: boolean } = {}): Stage {
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d')!, gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#dfe6eb'); gr.addColorStop(0.55, '#eef0f0'); gr.addColorStop(1, '#d5d6d4'); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace; scene.background = bg;
  const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), env = pm.fromScene(room, 0.04); room.dispose(); pm.dispose();
  scene.environment = env.texture; scene.environmentIntensity = 0.3; scene.environmentRotation.set(Math.PI / 2, 0, 0);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.7), rim = new THREE.DirectionalLight('#bcd3ff', 0.4), sky = new THREE.HemisphereLight('#f4f8ff', '#a0958a', 0.62); sky.position.set(0, 0, 1); rim.position.set(150, 160, 90);
  const map = o.light ? 2048 : 4096; sun.castShadow = true; sun.shadow.mapSize.set(map, map); sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.0003; sun.shadow.radius = 2.2;
  scene.add(sun, sun.target, rim, sky);
  let post: Post | null = null, W = 1, H = 1, R = 3, broken = false;
  const quick = (cam: THREE.PerspectiveCamera) => renderer.render(scene, cam);
  return {
    sun, quick,
    fine(cam) { if (broken) return quick(cam); try { post ??= makePost(renderer, W, H, o.light ? 10 : 18); post.render(scene, cam, R); } catch { broken = true; renderer.setRenderTarget(null); quick(cam); } },
    size(w, h) { W = w; H = h; post?.size(w, h); },
    scale(diag) { R = Math.max(0.8, Math.min(6, diag * 0.016)); },
    dispose() { post?.dispose(); env.dispose(); bg.dispose(); sun.shadow.dispose(); },
  };
}

interface Post { render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, radius: number): void; size(w: number, h: number): void; dispose(): void }
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** Oclusão de ambiente em espaço de tela, só a partir da profundidade: contato e frestas escurecem, planos não. */
function makePost(renderer: THREE.WebGLRenderer, w0: number, h0: number, samples: number): Post {
  const px = (v: number) => Math.max(1, Math.round(v * renderer.getPixelRatio())), color = new THREE.WebGLRenderTarget(px(w0), px(h0), { type: THREE.HalfFloatType, samples: 4 }); color.depthTexture = new THREE.DepthTexture(px(w0), px(h0), THREE.UnsignedIntType);
  const ao = new THREE.WebGLRenderTarget(px(w0), px(h0), { depthBuffer: false });
  const common = { tD: { value: color.depthTexture as THREE.Texture }, px: { value: new THREE.Vector2(1 / px(w0), 1 / px(h0)) }, nf: { value: new THREE.Vector2(1, 100) } };
  const LIN = 'uniform sampler2D tD; uniform vec2 px, nf; varying vec2 vUv; float lin(vec2 uv){ float d = texture2D(tD, uv).x * 2. - 1.; return 2. * nf.x * nf.y / (nf.y + nf.x - d * (nf.y - nf.x)); }\n';
  const aoMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...common, tan: { value: new THREE.Vector2(1, 1) }, R: { value: 3 } }, vertexShader: VERT, fragmentShader: `${LIN}uniform vec2 tan; uniform float R;
    vec3 pos(vec2 uv){ float z = lin(uv); return vec3((uv * 2. - 1.) * tan * z, -z); }
    void main(){
      if (texture2D(tD, vUv).x >= .99999) { gl_FragColor = vec4(1.); return; }
      vec3 p = pos(vUv), a = pos(vUv + vec2(px.x, 0.)) - p, b = p - pos(vUv - vec2(px.x, 0.)), c = pos(vUv + vec2(0., px.y)) - p, d = p - pos(vUv - vec2(0., px.y));
      vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));
      float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853, occ = 0.;
      for (int s = 0; s < 2; s++) { float r = s == 0 ? R : R * .28, sr = min(r / (-p.z * tan.y * 2.), .2);
        for (int i = 0; i < ${samples / 2}; i++) { float f = (float(i) + .5) / float(${samples / 2}), t = rot + f * 6.2831853 * 2.618 + float(s); vec2 o = vec2(cos(t) * tan.y / tan.x, sin(t)) * sr * sqrt(f); vec3 v = pos(vUv + o) - p; float l = length(v); occ += max(0., dot(v, n) / max(l, 1e-4) - .08) * smoothstep(r * 1.6, r * .25, l) * (s == 0 ? 1. : .85); } }
      gl_FragColor = vec4(vec3(clamp(1. - occ * ${(3.6 / samples).toFixed(4)}, 0., 1.)), 1.);
    }` });
  const out = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...common, tC: { value: color.texture }, tA: { value: ao.texture } }, vertexShader: VERT, fragmentShader: `${LIN}uniform sampler2D tC, tA;
    void main(){ float z = lin(vUv), s = 0., k = 0.; for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) { vec2 u = vUv + vec2(float(x), float(y)) * px * 1.15; float g = exp(-abs(lin(u) - z) * 60. / z * 8.) * exp(-float(x * x + y * y) * .16); s += texture2D(tA, u).x * g; k += g; }
      float a = pow(s / k, 1.6); vec3 c = texture2D(tC, vUv).rgb; gl_FragColor = vec4(c * mix(vec3(.30, .28, .29), vec3(1.), a), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const q1 = new FullScreenQuad(aoMat), q2 = new FullScreenQuad(out);
  return {
    render(scene, cam, radius) {
      common.nf.value.set(cam.near, cam.far); const t = Math.tan((cam.fov * Math.PI) / 360); aoMat.uniforms.tan.value.set(t * cam.aspect, t); aoMat.uniforms.R.value = radius;
      renderer.setRenderTarget(color); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(ao); q1.render(renderer); renderer.setRenderTarget(null); q2.render(renderer);
    },
    size(w, h) { color.setSize(px(w), px(h)); ao.setSize(px(w), px(h)); common.px.value.set(1 / px(w), 1 / px(h)); },
    dispose() { color.depthTexture?.dispose(); color.dispose(); ao.dispose(); aoMat.dispose(); out.dispose(); q1.dispose(); q2.dispose(); },
  };
}
