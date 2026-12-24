import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { projector } from '../core/geo';

maplibregl.setWorkerUrl(workerUrl);

interface Props { lat: number; lon: number; areaM: number; aspect: number; onMove(lat: number, lon: number): void }
export default function MapPanel({ lat, lon, areaM, aspect, onMove }: Props) {
  const el = useRef<HTMLDivElement>(null), map = useRef<maplibregl.Map | null>(null), marker = useRef<maplibregl.Marker | null>(null);
  const move = useRef(onMove), latest = useRef({ lat, lon, areaM, aspect });
  move.current = onMove; latest.current = { lat, lon, areaM, aspect };

  const corners = (la: number, lo: number, a: number, r: number) => {
    const p = projector(la, lo), w = a / 2, h = (a * r) / 2;
    return [p.inv(-w, -h), p.inv(w, -h), p.inv(w, h), p.inv(-w, h), p.inv(-w, -h)];
  };
  const draw = () => {
    const s = latest.current, src = map.current?.getSource('area') as maplibregl.GeoJSONSource | undefined;
    src?.setData({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [corners(s.lat, s.lon, s.areaM, s.aspect)] } });
  };
  const fit = (animate: boolean) => {
    const s = latest.current, c = corners(s.lat, s.lon, s.areaM, s.aspect);
    map.current?.fitBounds([c[0], c[2]] as [[number, number], [number, number]], { padding: 50, animate, duration: 900, maxZoom: 18 });
  };

  useEffect(() => {
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({ container: el.current!, style: 'https://tiles.openfreemap.org/styles/liberty', center: [lon, lat], zoom: 14, attributionControl: { compact: true }, pitchWithRotate: false });
    } catch { return; } // sem WebGL: busca, coordenadas e presets continuam funcionando
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('styleimagemissing', (e: { id: string }) => { if (!m.hasImage(e.id)) m.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); });
    marker.current = new maplibregl.Marker({ color: '#d98324', draggable: true }).setLngLat([lon, lat]).addTo(m);
    marker.current.on('dragend', () => { const p = marker.current!.getLngLat().wrap(); move.current(p.lat, p.lng); });
    m.on('click', (e) => { const p = e.lngLat.wrap(); move.current(p.lat, p.lng); });
    m.on('load', () => {
      m.addSource('area', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'area-fill', type: 'fill', source: 'area', paint: { 'fill-color': '#d98324', 'fill-opacity': 0.14 } });
      m.addLayer({ id: 'area-line', type: 'line', source: 'area', paint: { 'line-color': '#b8640f', 'line-width': 3 } });
      draw(); fit(false);
    });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => { marker.current?.setLngLat([lon, lat]); draw(); fit(true); }, [lat, lon]);
  useEffect(() => { draw(); fit(false); }, [areaM, aspect]);
  return <div ref={el} className="map" data-testid="map" />;
}
