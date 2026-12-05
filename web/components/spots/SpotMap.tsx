'use client';
// web/components/spots/SpotMap.tsx
// The Apple map that goes with a business name or address. Locked unless
// `movable`: no drag or zoom, so a phone can scroll past it. When it can't be
// drawn it says so; it never draws anything in its place.
// Mirrors mobile/components/spots/SpotMap.tsx.

import { useEffect, useRef, useState } from 'react';
import { loadMapKit, MAPKIT_ERROR_EVENT, type MapKit, type MKAnnotation, type MKMap } from '../../lib/mapkit';
import { nearestIndex } from '../../../shared/spotCards';
import { Icon } from '../icons';

export interface MapPoint { lat: number; lng: number; title: string; rank?: number }

/** A marker's balloon sits this far above the point it marks. */
const BALLOON_PX = 20;

export default function SpotMap({ points, movable = false, onOpen }: {
  points: MapPoint[];
  movable?: boolean;
  /** On a locked map: a tap opens the pin nearest to it. */
  onOpen?: (index: number) => void;
}) {
  const [kit, setKit] = useState<MapKit | null | undefined>(undefined);
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<MKMap | null>(null);
  const shown = useRef<MKAnnotation[]>([]);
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
    if (!movable) {
      Object.assign(created, {
        isScrollEnabled: false, isZoomEnabled: false, isRotationEnabled: false,
        showsMapTypeControl: false, showsZoomControl: false, showsCompass: 'hidden',
      });
    }
    map.current = created;
    return () => { created.destroy(); map.current = null; shown.current = []; };
  }, [kit, movable]);

  useEffect(() => {
    if (!kit || !map.current) return;
    map.current.removeAnnotations(shown.current);
    shown.current = points.map((p) => new kit.MarkerAnnotation(new kit.Coordinate(p.lat, p.lng), {
      title: p.title,
      // Required priority: a numbered pin is never hidden behind its neighbor.
      ...(p.rank ? { glyphText: String(p.rank), displayPriority: 1000 } : {}),
    }));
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

  function open(x: number, y: number) {
    const current = map.current;
    if (!current || !onOpen) return;
    const pins = shown.current.map((pin) => current.convertCoordinateToPointOnPage(pin.coordinate));
    const index = nearestIndex(pins, { x, y: y + BALLOON_PX });
    if (index >= 0) onOpen(index);
  }

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border-2 border-brown bg-cream-dark ${movable ? 'h-80' : 'h-48'}`}>
      <div ref={element} role="region" aria-label="Apple map" className="h-full w-full" />
      {/* Covers all but Apple's logo and legal link. Keyboard users open places from the list. */}
      {!movable && (
        <div aria-hidden="true" data-testid="map-cover" className={`absolute inset-x-0 top-0 bottom-7 ${onOpen ? 'cursor-pointer' : ''}`} onClick={(e) => open(e.pageX, e.pageY)} />
      )}
    </div>
  );
}
