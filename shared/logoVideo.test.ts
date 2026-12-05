import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// iPhone browsers play the HEVC .mov, which is tagged premultiplied alpha: any colour left
// in a transparent pixel is added onto the page and shows as a box behind the logo.
// Re-encode: ffmpeg -i straight.mov -vf format=gbrap,premultiply=inplace=1,format=bgra \
//   -c:v hevc_videotoolbox -alpha_quality 0.9 -b:v 450k -tag:v hvc1 -an out.mov
const mov = fileURLToPath(new URL('../web/public/brand/godoggydate-logo-animated-cutout.mov', import.meta.url));

// shortcut: skips without an ffmpeg that decodes HEVC alpha (7.1+), as on CI runners.
test('logo .mov is black wherever it is transparent', (t) => {
  const run = spawnSync('ffmpeg', ['-v', 'error', '-i', mov, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 });
  const px = run.stdout;
  let clear = 0;
  let colour = 0;
  for (let i = 0; run.status === 0 && i < px.length; i += 4) {
    if (px[i + 3] > 4) continue;
    clear++;
    colour += Math.max(px[i], px[i + 1], px[i + 2]);
  }
  if (!clear) return t.skip('no ffmpeg with HEVC alpha decoding');
  // A mean, because lossy encoding leaves a few stray edge pixels.
  assert.ok(colour / clear < 2, `transparent pixels average ${colour / clear}`);
});
