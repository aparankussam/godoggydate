// shared/photoMetadata.ts
// Strips a JPEG's metadata before it is uploaded where neighbors can see it.
// Phone photos carry GPS coordinates (and device and time) in EXIF and XMP, so
// a photo taken at home would publish the address. The web app redraws photos
// on a canvas instead (web/lib/storage.ts toMetadataFreeJpeg); the iPhone app
// has no image library for that, so it rewrites the file's segments here.
// Pure, no imports.

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;

/** The EXIF Orientation (1-8) in an APP1 body, or 0 when there is none. */
function exifOrientation(body: Uint8Array): number {
  // "Exif\0\0", then a TIFF header: byte order, 42, offset of IFD0.
  if (body.length < 14 || String.fromCharCode(...body.slice(0, 4)) !== 'Exif') return 0;
  const tiff = body.subarray(6);
  const little = tiff[0] === 0x49;
  const u16 = (i: number) => (little ? tiff[i] | (tiff[i + 1] << 8) : (tiff[i] << 8) | tiff[i + 1]);
  const u32 = (i: number) => (little ? u16(i) + u16(i + 2) * 65536 : u16(i) * 65536 + u16(i + 2));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return 0;
  const count = u16(ifd);
  for (let i = 0; i < count; i += 1) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) return 0;
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8);
      return value >= 1 && value <= 8 ? value : 0;
    }
  }
  return 0;
}

/** A minimal big-endian APP1 holding only the Orientation tag. */
function orientationSegment(orientation: number): number[] {
  const body = [
    0x45, 0x78, 0x69, 0x66, 0, 0, // "Exif\0\0"
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8, // "MM", 42, IFD0 at 8
    0, 1, // one entry
    0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, // Orientation, SHORT, 1
    0, 0, 0, 0, // no next IFD
  ];
  const length = body.length + 2;
  return [0xff, 0xe1, length >> 8, length & 0xff, ...body];
}

/** The JPEG without its APP1-APP15 segments (EXIF, XMP and the rest, except
 *  the color profile) and comments, keeping only the EXIF orientation so the photo isn't turned on
 *  its side. Null when the bytes aren't a well-formed JPEG. */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let orientation = 0;
  let insertAt = 1; // after SOI and any APP0 (JFIF), where EXIF belongs
  let i = 2;
  for (;;) {
    if (i + 4 > bytes.length || bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) { i += 1; continue; } // fill byte
    if (marker === EOI) { kept.push(bytes.subarray(i, i + 2)); break; }
    const end = i + 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
    if (end > bytes.length || end < i + 4) return null;
    if (marker === SOS) {
      // Image data runs to the first FF D9 (inside it every FF is followed by 00 or a
      // restart code). Anything after, such as the extra images or video an iPhone
      // appends with their own GPS, is cut.
      let eoi = end;
      while (eoi + 1 < bytes.length && !(bytes[eoi] === 0xff && bytes[eoi + 1] === EOI)) eoi += 1;
      if (eoi + 1 >= bytes.length) return null;
      kept.push(bytes.subarray(i, eoi + 2));
      break;
    }
    // The color profile (APP2 "ICC_PROFILE") stays: it holds no location, and without it colors shift.
    const isIcc = marker === 0xe2 && String.fromCharCode(...bytes.subarray(i + 4, Math.min(end, i + 15))) === 'ICC_PROFILE';
    const isApp = marker >= 0xe1 && marker <= 0xef && !isIcc;
    if (isApp || marker === 0xfe) {
      if (marker === 0xe1 && !orientation) orientation = exifOrientation(bytes.subarray(i + 4, end));
    } else {
      kept.push(bytes.subarray(i, end));
      if (marker === 0xe0 && insertAt === kept.length - 1) insertAt = kept.length;
    }
    i = end;
  }
  if (orientation) kept.splice(insertAt, 0, new Uint8Array(orientationSegment(orientation)));
  const out = new Uint8Array(kept.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of kept) { out.set(part, at); at += part.length; }
  return out;
}
