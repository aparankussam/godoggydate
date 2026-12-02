// Run from the repo root: node mobile/assets/icons/make-icons.cjs firebase/functions/node_modules/sharp mobile/assets/icons /dev/null
// The same paths live in web/components/icons.tsx; change both together.
// Draws the siren and gear once, writes SVG paths for the web and white PNGs (1x/2x/3x) for the app.
const sharp = require(require("path").resolve(process.argv[2]));
const fs = require('fs');
const out = process.argv[3];
function gear(n, ro, ri, top, base, hole) {
  const c = 12, r = d => d * Math.PI / 180, f = v => +v.toFixed(2);
  const pt = (a, R) => `${f(c + R * Math.cos(r(a)))} ${f(c + R * Math.sin(r(a)))}`;
  const step = 360 / n; let d = '';
  for (let i = 0; i < n; i++) {
    const a = i * step - 90;
    d += (i === 0 ? `M${pt(a - base, ri)}` : '') + `L${pt(a - top, ro)}A${ro} ${ro} 0 0 1 ${pt(a + top, ro)}L${pt(a + base, ri)}A${ri} ${ri} 0 0 1 ${pt(a + step - base, ri)}`;
  }
  return d + `ZM${c + hole} ${c}a${hole} ${hole} 0 1 0 ${-2 * hole} 0a${hole} ${hole} 0 1 0 ${2 * hole} 0Z`;
}
const SIREN_BODY = 'M5.7 18h12.6a1.7 1.7 0 0 1 0 3.4H5.7a1.7 1.7 0 0 1 0-3.4ZM6.8 18V12.6a5.2 5.2 0 0 1 10.4 0V18ZM10.3 11.2a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1-2.2 0v-2.4a1.1 1.1 0 0 1 1.1-1.1Z';
const SIREN_RAYS = 'M12 2.2v2.2M4.6 5.2l1.6 1.6M19.4 5.2l-1.6 1.6';
const GEAR = gear(8, 10, 7.6, 10, 15, 3.9);
const siren = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${SIREN_BODY}" fill="#fff" fill-rule="evenodd"/><path d="${SIREN_RAYS}" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>`;
// Gear viewBox padded by the 1.3 stroke so rounded tooth corners aren't clipped.
const gearSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.7 -0.7 25.4 25.4"><path d="${GEAR}" fill="#fff" stroke="#fff" stroke-width="1.3" stroke-linejoin="round" fill-rule="evenodd"/></svg>`;
// The Neighbarkhood tile drawings, in their own colors. The walker is one ink color, so the app can tint it.
const WALK = '<g fill="none" stroke="#2A1F4A" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="4.2" d="M11 13 L12 22 L8 29 L6 35 M12 22 L17 28 L17 35"/><path stroke-width="3.2" d="M11 14 L19 20 M11 14 L6 20"/><path stroke-width="1.4" d="M19 20 Q28 30 40 22"/><path stroke-width="2.8" d="M32 28 L30 35 M35 28 L36 35 M41 28 L40 35 M43 28 L46 35"/><path stroke-width="2.6" d="M31 24 Q26 22 27 17"/></g><g fill="#2A1F4A"><circle cx="12" cy="6" r="4.6"/><rect x="29" y="22" width="16" height="8" rx="4"/><circle cx="44" cy="19" r="5"/><rect x="45" y="18" width="7" height="4.5" rx="2.2"/><path d="M41 15 L39 21 L43 20 Z"/></g>';
const SHOP = '<g stroke="#2A1F4A" stroke-width="2.6" stroke-linejoin="round"><rect x="11" y="25" width="42" height="33" rx="2" fill="#FFF9EC"/><path d="M12 8 H52 L58 22 H6 Z" fill="#FF5C8D"/><path d="M6 22 Q10.3 31 14.7 22 Q19 31 23.3 22 Q27.7 31 32 22 Q36.3 31 40.7 22 Q45 31 49.3 22 Q53.7 31 58 22 Z" fill="#FF5C8D"/><path d="M22 8 L19 22 M32 8 V22 M42 8 L45 22" fill="none"/></g><g transform="translate(21 34) scale(1.1)" fill="#2A1F4A"><ellipse cx="10" cy="13.5" rx="5" ry="4.3"/><circle cx="3.6" cy="8.6" r="2.2"/><circle cx="7.4" cy="4.4" r="2.3"/><circle cx="12.6" cy="4.4" r="2.3"/><circle cx="16.4" cy="8.6" r="2.2"/></g>';
const art = (box, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box}">${body}</svg>`;
(async () => {
  for (const [name, svg, w, h] of [['walk', art('52 38', WALK), 41, 30], ['pawshop', art('64 64', SHOP), 32, 32]]) {
    for (const k of [1, 2, 3]) {
      await sharp(Buffer.from(svg), { density: 72 * k * 4 }).resize(w * k, h * k).png().toFile(`${out}/${name}${k > 1 ? '@' + k + 'x' : ''}.png`);
    }
  }
  for (const [name, svg, pt] of [['siren', siren, 23], ['gear', gearSvg, 26]]) {
    for (const k of [1, 2, 3]) {
      await sharp(Buffer.from(svg), { density: 72 * k * pt / 24 * 4 }).resize(pt * k, pt * k).png().toFile(`${out}/${name}${k > 1 ? '@' + k + 'x' : ''}.png`);
    }
  }
  fs.writeFileSync(process.argv[4], JSON.stringify({ SIREN_BODY, SIREN_RAYS, GEAR }, null, 1));
})();
