# Self-hosted fonts

`app/layout.tsx` loads these with `next/font/local`, so `next build` needs no network for fonts.
It used `next/font/google` before; on 2026-12-20 cache-less Vercel builds failed in that loader
(`Cannot read properties of null (reading '1')`) when Google answered with a font file URL that has no file extension.

| File | Font | License | Copyright |
| --- | --- | --- | --- |
| `chewy-latin-400.woff2` | Chewy Regular (v18) | Apache 2.0, `LICENSE-Chewy.txt` | Copyright (c) 2010 by Font Diner, Inc DBA Sideshow |
| `caveat-latin-700.woff2` | Caveat Bold (v23) | SIL OFL 1.1, `OFL-Caveat.txt` | Copyright 2014 The Caveat Project Authors |
| `nunito-latin-variable.woff2` | Nunito, variable weight 200-1000 (v32) | SIL OFL 1.1, `OFL-Nunito.txt` | Copyright 2014 The Nunito Project Authors |

The files are unmodified: byte-for-byte the `latin` files `next/font/google` served for the same requests
(Chewy 400, Caveat 700, Nunito 400 to 900):

- https://fonts.gstatic.com/s/chewy/v18/uK_94ruUb-k-wn52KjI9OPec.woff2
- https://fonts.gstatic.com/s/caveat/v23/WnznHAc5bAfYB2QRah7pcpNvOx-pjRV6eIWpYT5Kmgq3sw.woff2
- https://fonts.gstatic.com/s/nunito/v32/XRXV3I6Li01BKofINeaBTMnFcQ.woff2

Only the latin subset is shipped. Characters outside it (Latin Extended, Vietnamese, Cyrillic) use the
system fallback in the font stacks in `globals.css` and `tailwind.config.ts`.

To update one: request `https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&display=swap`
with a desktop Chrome user agent, download the file under `/* latin */`, replace it here, and keep the name in step with `layout.tsx`.
