import test from 'node:test';
import assert from 'node:assert/strict';
import { stripJpegMetadata } from './photoMetadata.ts';

const seg = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
/** A big-endian EXIF block: IFD0 with Orientation and a GPS pointer, and a GPS IFD with a latitude ref. */
const exif = (orientation: number) => [
  ...ascii('Exif'), 0, 0, ...ascii('MM'), 0, 42, 0, 0, 0, 8,
  0, 2,
  0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0,
  0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 38,
  0, 0, 0, 0,
  0, 1, 0, 1, 0, 2, 0, 0, 0, 2, ...ascii('N'), 0, 0, 0, 0, 0, 0, 0,
];
const scan = [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9];
const jpeg = (...segments: number[][]) => new Uint8Array([0xff, 0xd8, ...segments.flat(), ...scan]);

test('drops EXIF (GPS included), XMP and comments, keeps the picture and its orientation', () => {
  const app0 = seg(0xe0, ascii('JFIF\0'));
  const dqt = seg(0xdb, [0, 1, 2]);
  const out = stripJpegMetadata(jpeg(app0, seg(0xe1, exif(6)), seg(0xe1, ascii('http://ns.adobe.com/xap/1.0/\0<gps/>')), seg(0xfe, ascii('hi')), dqt));
  assert.ok(out);
  const text = String.fromCharCode(...out);
  assert.equal(text.includes('xap'), false);
  assert.equal(text.includes('hi'), false);
  assert.equal(text.includes('N'), false); // the GPS latitude ref
  // SOI, APP0, a fresh orientation-only EXIF, the rest unchanged.
  const fresh = stripJpegMetadata(out);
  assert.deepEqual(fresh, out); // stable
  assert.deepEqual([...out.slice(0, 2 + app0.length)], [0xff, 0xd8, ...app0]);
  assert.deepEqual([...out.slice(-(dqt.length + scan.length))], [...dqt, ...scan]);
  const app1 = out.slice(2 + app0.length, out.length - dqt.length - scan.length);
  assert.equal(app1[1], 0xe1);
  assert.equal(app1.length, 4 + 6 + 8 + 2 + 12 + 4);
  assert.equal(app1[app1.length - 7], 6); // orientation value (big-endian SHORT in the entry)
});

test('little-endian orientation is read too; no EXIF means no EXIF segment', () => {
  const le = [...ascii('Exif'), 0, 0, ...ascii('II'), 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0];
  const out = stripJpegMetadata(jpeg(seg(0xe1, le)));
  assert.ok(out);
  assert.equal(out[out.length - scan.length - 7], 8);
  assert.deepEqual(stripJpegMetadata(jpeg(seg(0xdb, [1]))), jpeg(seg(0xdb, [1])));
  const icc = seg(0xe2, ascii('ICC_PROFILE\0abc'));
  assert.deepEqual(stripJpegMetadata(jpeg(icc, seg(0xe2, ascii('MPF\0x')))), jpeg(icc));
});

test('anything after the end of the image (extra images, video) is cut', () => {
  const withTail = new Uint8Array([...jpeg(seg(0xdb, [1])), 0xff, 0xd8, ...ascii('GPS 30.1N'), 0xff, 0xd9]);
  assert.deepEqual(stripJpegMetadata(withTail), jpeg(seg(0xdb, [1])));
  // No end marker after the image data: broken.
  assert.equal(stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 3])), null);
});

test('not a JPEG, or a broken one, gives null', () => {
  assert.equal(stripJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), null);
  assert.equal(stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff])), null);
  assert.equal(stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0, 3, 1])), null);
});
