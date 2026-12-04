'use client';
// web/components/spots/SpotMap.tsx
// The Apple map that goes with any business name or address on screen. When it
// can't be drawn it says so; it never draws anything in its place.

import { useEffect, useRef, useState } from 'react';
import { loadMapKit, MAPKIT_ERROR_EVENT, type MapKit, type MKMap } from '../../lib/mapkit';
import { Icon } from '../icons';

export interface MapPoint { lat: number; lng: number; title: string }

export default function SpotMap({ points }: { points: MapPoint[] }) {
  const [kit, setKit] = useState<MapKit | null | undefined>(undefined);
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<MKMap | null>(null);
  const shown = useRef<unknown[]>([]);
  const key = JSON.stringify(points);

  useEffect(() => {
    let active = true;
    void loadMapKit().then((k) => { if (active) setKit(k); });
    const refused = () => setKit(null);
    window.addEventListener(MAPKIT_ERROR_EVENT, refused);
    return () => { active = false; window.removeEventListener(MAPKIT_ERROR_EVENT, refused); };
  }, []);

  useEffect(() => {
    if (!kit || !element.current) return undefined;
    const created = new kit.Map(element.current);
    map.current = created;
    return () => { created.destroy(); map.current = null; shown.current = []; };
  }, [kit]);

  useEffect(() => {
    if (!kit || !map.current) return;
    map.current.removeAnnotations(shown.current);
    shown.current = points.map((p) => new kit.MarkerAnnotation(new kit.Coordinate(p.lat, p.lng), { title: p.title }));
    if (shown.current.length) map.current.showItems(shown.current);
    // `key` stands for `points`, a new array each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kit, key]);

  if (kit === null) {
    return (
      <p role="note" className="flex items-center gap-2 rounded-xl border-2 border-dashed border-brown bg-cream-dark px-3 py-3 text-[14px] font-extrabold text-brown">
        <Icon name="map-marker-outline" size={20} />
        Map unavailable. Apple Maps can’t be shown right now.
      </p>
    );
  }
  return <div ref={element} role="region" aria-label="Apple map" className="h-52 w-full overflow-hidden rounded-xl border-2 border-brown bg-cream-dark" />;
}
