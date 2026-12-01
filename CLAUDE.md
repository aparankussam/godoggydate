# GoDoggyDate

## Layout

- `web/` Next.js site and API routes: `app/`, `components/`, `lib/`
- `mobile/` Expo iPhone app: `app/` (routes), `components/`, `lib/`
- `shared/` pure logic used by web and iPhone, with tests beside it
- `firebase/functions/src/` Cloud Functions; `firebase/tests/` rules and callable tests
- `firestore.rules`, `storage.rules`, `firestore.indexes.json` at the root
- `scripts/` seeding, admin and audit scripts

Functions can't import `shared/` at runtime, so they keep copies of some modules. `shared/serverMirrors.test.ts` and `shared/contentFilterMirror.test.ts` fail when a copy drifts: edit both.

## Checks

Run what your change touches (full list: `.github/workflows/ci.yml`).

- Shared: `node --experimental-strip-types --no-warnings --test shared/*.test.ts`
- Mobile helpers: same command on `lib/*.test.ts`, from `mobile/`
- Web: in `web/`, `npm run lint`, `npx tsc --noEmit`, `npm run build`
- Mobile: in `mobile/`, `npm run lint`, `npm run typecheck`
- Functions: `npm run build` in `firebase/functions/`
- Rules: `npx --yes firebase-tools@13 emulators:exec --only firestore,storage --project demo-rules-test "npm --prefix firebase/tests test"`
- Callable tests: see `firebase/tests/README.md`

## Running locally

- Use emulators (`demo-godoggydate`) for end-to-end work: `TESTING-LOCAL.md` section 7. Web preview config is `web-emulators`.
- `next build` breaks a running `next dev`; restart it afterwards.

## Keep context small

- Search first. Several files are 700–1,400 lines (`DogProfileForm.tsx`, the web and mobile profile and chat screens, `functions/src/index.ts`): read line ranges.
- Don't read lockfiles, `research_notes/` or `reports/` unless the task needs them.
- Quiet flags on builds and tests.
- Simulator and browser: read text where it's enough; take small screenshots (`scale` 0.5) for visual checks.
- A helper costs a large startup load. Use one only for broad searches or independent review.
- Small fixes need no brainstorm or written plan; keep that chain for new features.
