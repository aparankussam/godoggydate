'use client';
// web/lib/mapkit.ts
// Apple's MapKit JS, loaded once, only when a screen needs it. The token is
// domain-restricted and set by the owner (NEXT_PUBLIC_MAPKIT_TOKEN); without it,
// or when Apple refuses it, callers get null and say the map is unavailable.
// Apple's license bars storing map data: nothing here saves or logs it.

const TOKEN = process.env.NEXT_PUBLIC_MAPKIT_TOKEN?.trim() ?? '';
const SCRIPT = 'https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.core.js';
const LOAD_TIMEOUT_MS = 10_000;
export const MAPKIT_ERROR_EVENT = 'gdd:mapkit-error';

// Only what we call; MapKit JS ships no types and one screenful isn't worth a dependency.
export interface MKCoordinate { latitude: number; longitude: number }
export interface MKPlace { id?: string | null; name?: string | null; formattedAddress?: string | null; coordinate: MKCoordinate }
export interface MKAutocompleteResult { id?: string | null; displayLines: string[]; coordinate?: MKCoordinate | null }
export interface MKAnnotation { coordinate: MKCoordinate }
export interface MKMap {
  showItems(items: MKAnnotation[]): void;
  removeAnnotations(items: MKAnnotation[]): void;
  convertCoordinateToPointOnPage(coordinate: MKCoordinate): { x: number; y: number };
  destroy(): void;
}
/** MapKit JS 5 answers through a callback only: without one it throws, and it returns a request number, not a promise. */
type Done<T> = (error: Error | null, data: T) => void;
export const answer = <T>(call: (done: Done<T>) => void) =>
  new Promise<T>((resolve, reject) => call((error, data) => (error ? reject(error) : resolve(data))));

export interface MapKit {
  init(options: { authorizationCallback: (done: (token: string) => void) => void }): void;
  addEventListener(type: 'error', listener: () => void): void;
  Map: new (element: HTMLElement) => MKMap;
  Coordinate: new (latitude: number, longitude: number) => MKCoordinate;
  MarkerAnnotation: new (coordinate: MKCoordinate, options: { title: string; glyphText?: string; displayPriority?: number }) => MKAnnotation;
  PlaceLookup: new () => { getPlace(id: string, done: Done<MKPlace>): number };
  Search: new (options?: object) => {
    autocomplete(query: string, done: Done<{ results: MKAutocompleteResult[] }>, options?: object): number;
    search(query: MKAutocompleteResult, done: Done<{ places: MKPlace[] }>): number;
  };
}

type MapKitWindow = Window & { mapkit?: MapKit; gddMapKitReady?: () => void };

let loading: Promise<MapKit | null> | null = null;
let refused = false;

export function loadMapKit(): Promise<MapKit | null> {
  if (!TOKEN || typeof window === 'undefined' || refused) return Promise.resolve(null);
  loading ??= new Promise((resolve) => {
    const w = window as MapKitWindow;
    const script = document.createElement('script');
    const finish = (kit: MapKit | null) => {
      clearTimeout(timer);
      if (!kit) { loading = null; script.remove(); } // a later screen may try again
      resolve(kit);
    };
    const timer = setTimeout(() => finish(null), LOAD_TIMEOUT_MS);
    w.gddMapKitReady = () => {
      const kit = w.mapkit;
      if (!kit) { finish(null); return; }
      try {
        kit.addEventListener('error', () => { refused = true; window.dispatchEvent(new Event(MAPKIT_ERROR_EVENT)); });
        kit.init({ authorizationCallback: (done) => done(TOKEN) });
        finish(kit);
      } catch {
        finish(null);
      }
    };
    script.src = SCRIPT;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.callback = 'gddMapKitReady';
    script.dataset.libraries = 'services,full-map';
    script.onerror = () => finish(null);
    document.head.appendChild(script);
  });
  return loading;
}
