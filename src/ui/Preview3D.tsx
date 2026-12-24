import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { LayerResult, Structure } from '../core/pipeline';

/** Enquadramento pedido: tudo ou uma estrutura (índice). `n` muda a cada pedido, para repetir o mesmo alvo. */
export interface View { target: 'all' | number; n: number }
interface Props { layers: LayerResult[]; structures: Structure[]; /** Cores trocadas pelo usuário, por chave da peça. */ colors: Record<string, string>; view: View; selected: number | null; onSelect(i: number | null): void; hidden: Set<string>; wireframe: boolean; section: number; fallback: string }
interface Scene { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; group: THREE.Group; mark: THREE.Group; sun: THREE.DirectionalLight; plane: THREE.Plane; draw(): void; fly(to: THREE.Vector3, target: THREE.Vector3, now: boolean): void; relight(): void }
type Pick = (x: number, y: number) => number | null;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DRAG_PX = 5;

/** Três quartos da fachada, pelo lado e pela altura mais baixa em que os vizinhos não tapam a frente do monumento. */
function clearView(s: Structure, town: THREE.Object3D[], box: THREE.Box3, back: number): [number, number] {
  const c = box.getCenter(new THREE.Vector3()), z = box.min.z + (box.max.z - box.min.z) * 0.1, hw = (box.max.x - box.min.x) / 2, hh = (box.max.y - box.min.y) / 2, ray = new THREE.Raycaster();
  const reach = (a: number) => Math.min(hw / Math.max(1e-6, Math.abs(Math.cos(a))), hh / Math.max(1e-6, Math.abs(Math.sin(a))));
  let best: [number, number] = [0, 0], least = Infinity;
  for (const up of [0.36, 0.5, 0.64, 0.78]) for (const az of s.front === undefined ? [back] : [s.front - 0.62, s.front + 0.62]) {
    const f = s.front ?? az, d = reach(f) * 0.85;
    // Raios que saem da frente, rente ao chão, até a câmera.
    const n = [-0.75, -0.4, 0, 0.4, 0.75].filter((k) => {
      const side = reach(f + Math.PI / 2) * k; ray.set(V(c.x + Math.cos(f) * d - Math.sin(f) * side, c.y + Math.sin(f) * d + Math.cos(f) * side, z), V(Math.cos(az) * Math.cos(up), Math.sin(az) * Math.cos(up), Math.sin(up)));
      return ray.intersectObjects(town, false).length > 0;
    }).length;
    if (n < least) { least = n; best = [az, up]; }
    if (!n) return best;
  }
  return best;
}

export default function Preview3D({ layers, structures, colors, view, selected, onSelect, hidden, wireframe, section, fallback }: Props) {
  const el = useRef<HTMLDivElement>(null), ctx = useRef<Scene | null>(null), shownFor = useRef<LayerResult[] | null>(null);
  const [failed, setFailed] = useState(false);
  const pick = useRef<Pick>(() => null), select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    const host = el.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); } catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.localClippingEnabled = true;
    // A cena é estática: a sombra só é refeita quando a luz ou as peças mudam.
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e6eaed');
    const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 4000);
    camera.up.set(0, 0, 1); camera.position.set(-100, -240, 190);
    const sun = new THREE.DirectionalLight('#fff4e2', 2.5), fill = new THREE.DirectionalLight('#cfe0ff', 0.6);
    sun.position.set(-120, -90, 190); fill.position.set(150, 120, 80);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.normalBias = 0.06; sun.shadow.bias = -0.0004;
    scene.add(new THREE.HemisphereLight('#ffffff', '#99948c', 1.35), sun, sun.target, fill);
    const group = new THREE.Group(), mark = new THREE.Group();
    scene.add(group, mark);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.maxPolarAngle = Math.PI * 0.95; controls.minDistance = 4; controls.maxDistance = 1500;
    let queued = 0, flying = 0;
    const draw = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; renderer.render(scene, camera); }); };
    const stop = () => { cancelAnimationFrame(flying); flying = 0; };
    /** Leva a câmera em arco: interpola o alvo e, em coordenadas esféricas, a posição em volta dele. */
    const fly = (to: THREE.Vector3, target: THREE.Vector3, now: boolean) => {
      stop();
      const t0 = controls.target.clone(), a = new THREE.Spherical().setFromVector3(turn(camera.position.clone().sub(t0))), b = new THREE.Spherical().setFromVector3(turn(to.clone().sub(target)));
      let dt = b.theta - a.theta; dt -= 2 * Math.PI * Math.round(dt / (2 * Math.PI));
      a.radius = Math.max(a.radius, 1e-3);
      const put = (k: number) => { controls.target.lerpVectors(t0, target, k); camera.position.copy(back(new THREE.Vector3().setFromSpherical(new THREE.Spherical(a.radius * (b.radius / a.radius) ** k, a.phi + (b.phi - a.phi) * k, a.theta + dt * k)))).add(controls.target); controls.update(); draw(); };
      if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) { put(1); return; }
      const start = performance.now(), step = (time: number) => { const u = Math.min(1, Math.max(0, (time - start) / 850)); put(u * u * (3 - 2 * u)); flying = u < 1 ? requestAnimationFrame(step) : 0; };
      flying = requestAnimationFrame(step);
    };
    controls.addEventListener('change', draw); controls.addEventListener('start', stop);
    const size = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); draw(); };
    const ro = new ResizeObserver(size);
    ro.observe(host);
    // Clique ≠ arrasto: um só ponteiro, botão principal, sem sair do lugar.
    let down: { id: number; x: number; y: number } | null = null, pointers = 0; const cv = renderer.domElement;
    const onDown = (e: PointerEvent) => { pointers++; down = pointers === 1 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null; };
    const onUp = (e: PointerEvent) => { pointers = Math.max(0, pointers - 1); const d = down; down = null; if (!d || d.id !== e.pointerId || e.type !== 'pointerup' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_PX) return; const r = cv.getBoundingClientRect(); select.current(pick.current(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)); };
    cv.addEventListener('pointerdown', onDown); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
    const relight = () => { renderer.shadowMap.needsUpdate = true; draw(); };
    ctx.current = { renderer, scene, camera, controls, group, mark, sun, plane: new THREE.Plane(V(0, 1, 0), 1e6), draw, fly, relight };
    size();
    return () => { stop(); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp); ro.disconnect(); cancelAnimationFrame(queued); controls.dispose(); disposeGroup(group); disposeGroup(mark); sun.shadow.dispose(); renderer.dispose(); cv.remove(); ctx.current = null; shownFor.current = null; };
  }, []);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    disposeGroup(c.group);
    for (const l of layers) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(l.mesh.positions, 3));
      g.setIndex(new THREE.BufferAttribute(l.mesh.indices, 1));
      const mat = new THREE.MeshStandardMaterial({ color: l.color, flatShading: true, roughness: l.id === 'water' ? 0.35 : 0.85, side: THREE.DoubleSide, shadowSide: THREE.BackSide, clippingPlanes: [c.plane] });
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData = { layer: l.key, id: l.id, color: l.color, owner: l.owner };
      c.group.add(mesh);
    }
    const ray = new THREE.Raycaster();
    pick.current = (x, y) => {
      ray.setFromCamera(new THREE.Vector2(x, y), c.camera);
      // Só vale o que está à vista: peças ocultas e a metade cortada não recebem o clique.
      const hit = ray.intersectObjects(c.group.children.filter((m) => m.visible), false).find((h) => c.plane.distanceToPoint(h.point) >= 0), o = (hit?.object.userData.owner as Int32Array | undefined)?.[hit!.faceIndex ?? -1];
      return o === undefined || o < 0 ? null : o;
    };
  }, [layers]);

  useEffect(() => {
    const c = ctx.current;
    if (!c || !layers.length) return;
    const s = typeof view.target === 'number' ? structures[view.target] : undefined, box = s ? new THREE.Box3(V(...s.min), V(...s.max)) : new THREE.Box3().setFromObject(c.group), now = c.controls.target.clone().sub(c.camera.position);
    if (box.isEmpty()) return;
    // Monumento: três quartos da fachada. Prédio: mantém o lado de onde se olha. Geral: frente da peça, onde fica a placa.
    const [az, up] = s?.kind === 'monument' ? clearView(s, c.group.children.filter((m) => m.userData.id === 'buildings'), box, Math.atan2(-now.y, -now.x)) : [s ? Math.atan2(-now.y, -now.x) : -1.97, s ? 0.6 : 0.66], dir = V(Math.cos(az) * Math.cos(up), Math.sin(az) * Math.cos(up), Math.sin(up));
    const target = box.getCenter(new THREE.Vector3());
    const all = new THREE.Box3().setFromObject(c.group), R = all.getSize(new THREE.Vector3()).length(), mid = all.getCenter(new THREE.Vector3()), la = az + (s ? 0.75 : -0.62);
    // Luz pela frente do que se vê, senão fachadas voltadas para o outro lado ficam apagadas.
    c.sun.target.position.copy(mid); c.sun.position.copy(mid).addScaledVector(V(Math.cos(la) * 0.72, Math.sin(la) * 0.72, 0.78), R);
    Object.assign(c.sun.shadow.camera, { left: -R / 1.9, right: R / 1.9, top: R / 1.9, bottom: -R / 1.9, near: 1, far: R * 2.2 }); c.sun.shadow.camera.updateProjectionMatrix();
    c.relight();
    const first = shownFor.current !== layers; shownFor.current = layers;
    c.fly(target.clone().addScaledVector(dir, Math.max(6, fit(box, target, dir, c.camera) * (s ? (s.kind === 'monument' ? 1.04 : 2) : 1.04))), target, first);
  }, [layers, structures, view]);

  // Destaque da seleção: véu sobre o prédio; no monumento, só a caixa, para não encobrir as cores.
  useEffect(() => {
    const c = ctx.current, s = selected === null ? undefined : structures[selected];
    if (!c) return;
    disposeGroup(c.mark);
    if (s?.kind === 'monument') { const b = new THREE.BoxGeometry(...V(...s.max).sub(V(...s.min)).toArray()), m = new THREE.LineSegments(new THREE.EdgesGeometry(b), new THREE.LineBasicMaterial({ color: '#b8640f', transparent: true, opacity: 0.55 })); b.dispose(); m.position.copy(V(...s.max).add(V(...s.min)).multiplyScalar(0.5)); c.mark.add(m); }
    else if (s) for (const l of layers) if (l.owner?.includes(selected!)) {
      const idx: number[] = []; l.owner.forEach((o, f) => { if (o === selected) idx.push(l.mesh.indices[f * 3], l.mesh.indices[f * 3 + 1], l.mesh.indices[f * 3 + 2]); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(l.mesh.positions, 3)); g.setIndex(idx);
      c.mark.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ff8a1f', transparent: true, opacity: 0.38, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false, clippingPlanes: [c.plane] })));
    }
    c.draw();
  }, [layers, structures, selected]);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    for (const m of c.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) { m.visible = !hidden.has(m.userData.layer); m.material.wireframe = wireframe; m.material.color.set(colors[m.userData.layer] ?? m.userData.color); }
    const box = new THREE.Box3().setFromObject(c.group);
    c.plane.constant = section > 0 && !box.isEmpty() ? -(box.min.y + (box.max.y - box.min.y) * section) : 1e6;
    c.relight();
  }, [layers, colors, hidden, wireframe, section]);

  return <div ref={el} className="preview" data-testid="preview">{failed && <p className="empty">{fallback}</p>}</div>;
}

/** Menor distância em que os oito cantos da caixa cabem na tela, olhando de `dir`. */
function fit(box: THREE.Box3, at: THREE.Vector3, dir: THREE.Vector3, cam: THREE.PerspectiveCamera): number {
  const right = V(0, 0, 1).cross(dir).normalize(), up = dir.clone().cross(right), ty = Math.tan((cam.fov * Math.PI) / 360) * 0.94, tx = ty * cam.aspect; let d = 0;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) { const p = V(x, y, z).sub(at), k = p.dot(dir); d = Math.max(d, Math.abs(p.dot(right)) / tx + k, Math.abs(p.dot(up)) / ty + k); }
  return d;
}
// O Spherical do three usa y para cima; a cena usa z.
const turn = (v: THREE.Vector3) => v.set(v.x, v.z, -v.y), back = (v: THREE.Vector3) => v.set(v.x, -v.z, v.y);

function disposeGroup(g: THREE.Group) {
  for (const m of [...g.children] as THREE.Mesh[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); g.remove(m); }
}
