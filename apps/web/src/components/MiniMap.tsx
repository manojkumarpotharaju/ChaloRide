'use client';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';

export interface Pt { id: string; lat: number; lng: number; color?: string; label?: string }

/** MapLibre + OpenFreeMap tiles (free, no key). */
export function MiniMap({ points, height = 320, center = { lat: 17.385, lng: 78.4867 } }: { points: Pt[]; height?: number; center?: { lat: number; lng: number } }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = new maplibregl.Map({ container: el.current, style: 'https://tiles.openfreemap.org/styles/liberty', center: [center.lng, center.lat], zoom: 11 });
    return () => { map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!map.current) return;
    markers.current.forEach((m) => m.remove());
    markers.current = points.map((p) => {
      const d = document.createElement('div');
      d.style.cssText = `width:14px;height:14px;border-radius:50%;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);background:${p.color ?? '#F59E0B'}`;
      if (p.label) d.title = p.label;
      return new maplibregl.Marker({ element: d }).setLngLat([p.lng, p.lat]).addTo(map.current!);
    });
    if (points.length === 1) map.current.easeTo({ center: [points[0]!.lng, points[0]!.lat], zoom: 14 });
  }, [points]);
  return <div ref={el} style={{ height }} className="w-full overflow-hidden rounded-[12px] border border-outline-variant" />;
}
