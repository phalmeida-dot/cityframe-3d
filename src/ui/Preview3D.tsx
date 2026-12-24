import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { LayerResult } from '../core/pipeline';

interface Props { layers: LayerResult[]; /** Cores trocadas pelo usuário, por chave da peça. */ colors: Record<string, string>; /** Enquadra só o monumento. */ focus: boolean; hidden: Set<string>; wireframe: boolean; section: number; resetKey: number; fallback: string }
interface Scene { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; group: THREE.Group; plane: THREE.Plane; draw(): void }

export default function Preview3D({ layers, colors, focus, hidden, wireframe, section, resetKey, fallback }: Props) {
  const el = useRef<HTMLDivElement>(null), ctx = useRef<Scene | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = el.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); } catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.localClippingEnabled = true;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e6eaed');
    const camera = new THREE.PerspectiveCamera(38, 1, 1, 4000);
    camera.up.set(0, 0, 1);
    const sun = new THREE.DirectionalLight('#fff4e2', 2.6), fill = new THREE.DirectionalLight('#cfe0ff', 0.7);
    sun.position.set(-120, -90, 190); fill.position.set(150, 120, 80);
    scene.add(new THREE.HemisphereLight('#ffffff', '#8b8f94', 1.1), sun, fill);
    const group = new THREE.Group();
    scene.add(group);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.maxPolarAngle = Math.PI * 0.95;
    let queued = 0;
    const draw = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; renderer.render(scene, camera); }); };
    controls.addEventListener('change', draw);
    const size = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); draw(); };
    const ro = new ResizeObserver(size);
    ro.observe(host);
    ctx.current = { renderer, scene, camera, controls, group, plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6), draw };
    size();
    return () => { ro.disconnect(); cancelAnimationFrame(queued); controls.dispose(); disposeGroup(group); renderer.dispose(); renderer.domElement.remove(); ctx.current = null; };
  }, []);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    disposeGroup(c.group);
    for (const l of layers) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(l.mesh.positions, 3));
      g.setIndex(new THREE.BufferAttribute(l.mesh.indices, 1));
      const mat = new THREE.MeshStandardMaterial({ color: l.color, flatShading: true, roughness: l.id === 'water' ? 0.35 : 0.85, side: THREE.DoubleSide, clippingPlanes: [c.plane] });
      const mesh = new THREE.Mesh(g, mat);
      mesh.userData = { layer: l.key, id: l.id, color: l.color };
      c.group.add(mesh);
    }
  }, [layers]);

  useEffect(() => {
    const c = ctx.current;
    if (!c || !layers.length) return;
    const box = new THREE.Box3(), mon = focus ? c.group.children.filter((m) => m.userData.id === 'monument') : [];
    if (mon.length) mon.forEach((m) => box.expandByObject(m)); else box.setFromObject(c.group);
    const s = box.getSize(new THREE.Vector3()), t = box.getCenter(new THREE.Vector3());
    // Distância que faz a esfera envolvente caber no menor ângulo de visão.
    const fov = (c.camera.fov * Math.PI) / 360, half = Math.min(fov, Math.atan(Math.tan(fov) * c.camera.aspect)), d = (s.length() / 2 / Math.sin(half)) * 0.88;
    c.controls.target.copy(t);
    c.camera.position.copy(t).add((mon.length ? new THREE.Vector3(0.74, -0.52, 0.42) : new THREE.Vector3(-0.33, -0.78, 0.62)).normalize().multiplyScalar(d));
    c.controls.update(); c.draw();
  }, [layers, resetKey]);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    for (const m of c.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) { m.visible = !hidden.has(m.userData.layer); m.material.wireframe = wireframe; m.material.color.set(colors[m.userData.layer] ?? m.userData.color); }
    const box = new THREE.Box3().setFromObject(c.group);
    c.plane.constant = section > 0 && !box.isEmpty() ? -(box.min.y + (box.max.y - box.min.y) * section) : 1e6;
    c.draw();
  }, [layers, colors, hidden, wireframe, section]);

  return <div ref={el} className="preview" data-testid="preview">{failed && <p className="empty">{fallback}</p>}</div>;
}

function disposeGroup(g: THREE.Group) {
  for (const m of [...g.children] as THREE.Mesh[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); g.remove(m); }
}
