# Redesign Stage 1: Cards, Pinned Frame and Lost-Dog Siren

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Barks, howls and replies get a clear dog header, regular-weight text, one icon row and a "⋯" menu; pinned posts match on web and iPhone; the lost-dog bar becomes a red siren alert.

**Architecture:** New pure rules go in `shared/postCards.ts`, used by both apps. Existing components are restyled in place; no data, rules or Cloud Functions change.

**Tech Stack:** Next.js + Tailwind (`web/`), Expo/React Native + Reanimated + expo-haptics (`mobile/`), `node --test` for `shared/`.

**Spec:** `docs/superpowers/specs/2026-12-05-social-cards-redesign-design.md`, sections 1, 2, 3, 6, 7.

## Stages

| Stage | Contents | Spec |
|---|---|---|
| **1 (this plan)** | Cards, icon row, type tags, pinned frame, siren | 1, 2, 3, 6, 7 |
| 2 | Photo stacks, reply preview | 4 |
| 3 | Sniff Spots cards, locked maps, vote sheet | 5 |
| 4 | Discover landing with photo tokens, one radius per account | 8, phase 1 |
| 5 | Animated cartoon dogs | 8, phase 2 |

Each later stage gets its own plan after the one before it is seen working.

## Global Constraints

- Web and iPhone mirror each other: change the twin named in each file's header comment.
- Icon buttons: at least 44px touch target, accessible name including the count ("Replies, 4"), `aria-pressed` / `accessibilityState.selected` on toggles. Web icon buttons also get `title`.
- Message text is regular weight (400), 15–16px, line height about 1.45. Names stay black weight, 15–16px. Meta lines 12–13px semibold in brown-mid.
- Dog photo 40px on posts and howls, 28px on replies, white inner ring, pink (`#FF5C8D`) outer ring, paw fallback.
- Tag text on its tint passes WCAG AA.
- No share icon. No new "like". Who may see which answer is unchanged.
- Siren: one red ↔ white cycle every 1.2s, eased; only for alerts under 6 hours old; still with reduce motion; text never moves.
- No Firestore reads added in this stage.
- Web icons: add names to `web/scripts/make-icons.cjs` and regenerate; never hand-edit `mdi-paths.ts`. iPhone uses `Glyph` with the same MaterialCommunityIcons names.

## Review Focus

- A count of 0: no number is drawn beside the icon (Task 1 test).
- An author-only answer count ("I'd like it", "Might be mine", "I can help") never shows to anyone but the author (Task 1 test).
- A post that expires while on screen: the time label disappears, never "-3m left" (Task 1 test).
- An alert with no created time: red siren, no animation (Task 1 test).
- A very long dog name on a 320px screen: the name wraps or truncates, the tag and "⋯" stay on screen (Tasks 3, 4, 8).

---

### Task 0: Branch

- [ ] **Step 1:** `git fetch origin main && git switch -c feat/redesign-stage-1 origin/main` (PR 34 is merged; the untracked spec and plan come along).
- [ ] **Step 2:** Commit the spec and this plan: `git add docs/superpowers && git commit -m "docs: social redesign spec and stage 1 plan"`.

### Task 1: Shared card rules

**Files:**
- Create: `shared/postCards.ts`
- Test: `shared/postCards.test.ts`

**Interfaces:**
- Consumes: `POST_RESPONSES`, `responseLabel`, `isPostLive`, types `CityPost`, `PostTemplate`, `ResponseKind`, `ResponseCounts` from `./cityFeed`. Import the way sibling shared modules do, so both `node --test` and the app bundlers resolve it.
- Produces:
  - `type TagTone = 'teal' | 'amber' | 'red' | 'purple' | 'blue' | 'pink'`
  - `TYPE_TONE: Record<PostTemplate, TagTone>`: walk_buddy teal, heads_up amber, found_dog red, free_lend purple, ask blue, sitter_swap pink, recommend blue
  - `REACTION_ICONS: Record<ResponseKind, string>`: in `walk`, same `hand-back-right`, seen `eye`, want `gift`, mine `dog`, help `home-heart`, cheer `party-popper`, all_clear `check-circle-outline`
  - `tagTime(expiresAtMs: number, nowMs: number): string | null`
  - `splitAnswers(offered: { row: ResponseKind[]; pink: ResponseKind | null }): { primary: ResponseKind | null; menu: ResponseKind[] }`
  - `rowKind(post: { template: PostTemplate; closedAtMs: number }, own: boolean, primary: ResponseKind | null): ResponseKind | null`: `primary`; else for the owner `'cheer'` when closed, or the template's first answer; else null
  - `rowCount(template: PostTemplate, kind: ResponseKind, own: boolean, counts: ResponseCounts): number | null`
  - `answerButtonText(post: Pick<CityPost, 'template' | 'swap'>, kind: ResponseKind, count: number): string`
  - `FRESH_ALERT_MS = 6 * 60 * 60 * 1000`; `isFreshAlert(createdMs: number, nowMs: number): boolean`
  - `liveArrivals(known: ReadonlySet<string> | null, ids: readonly string[]): string[]`: ids not in `known`; empty when `known` is null (first load)

- [ ] **Step 1: Write the failing tests**

```ts
const H = 3_600_000, NOW = 1_000 * H;
test('time on the tag', () => {
  assert.equal(tagTime(NOW + 5 * H + 1, NOW), '5h left');
  assert.equal(tagTime(NOW + 40 * 60_000, NOW), '40m left');
  assert.equal(tagTime(NOW + 30_000, NOW), '1m left');
  assert.equal(tagTime(NOW + 50 * H, NOW), '2d left');
  assert.equal(tagTime(NOW, NOW), null);
  assert.equal(tagTime(NOW - H, NOW), null);
});
test('All clear goes to the menu', () => {
  assert.deepEqual(splitAnswers({ row: ['seen', 'all_clear'], pink: null }), { primary: 'seen', menu: ['all_clear'] });
  assert.deepEqual(splitAnswers({ row: ['all_clear'], pink: null }), { primary: null, menu: ['all_clear'] });
  assert.deepEqual(splitAnswers({ row: [], pink: 'in' }), { primary: 'in', menu: [] });
});
test('counts keep their audience', () => {
  assert.equal(rowCount('walk_buddy', 'in', false, { in: 3 }), 3);
  assert.equal(rowCount('walk_buddy', 'in', false, {}), null);
  assert.equal(rowCount('free_lend', 'want', false, { want: 2 }), null);
  assert.equal(rowCount('free_lend', 'want', true, { want: 2 }), 2);
  assert.equal(rowCount('heads_up', 'cheer', false, { cheer: 4 }), 4);
});
test('the owner row', () => {
  assert.equal(rowKind({ template: 'walk_buddy', closedAtMs: 0 }, true, null), 'in');
  assert.equal(rowKind({ template: 'walk_buddy', closedAtMs: 5 }, true, null), 'cheer');
  assert.equal(rowKind({ template: 'walk_buddy', closedAtMs: 0 }, false, null), null);
});
test('button text', () => {
  const p = (template: 'walk_buddy' | 'heads_up' | 'ask') => ({ template, swap: undefined });
  assert.equal(answerButtonText(p('walk_buddy'), 'in', 3), 'I\'m in · 3 dogs');
  assert.equal(answerButtonText(p('walk_buddy'), 'in', 1), 'I\'m in · 1 dog');
  assert.equal(answerButtonText(p('walk_buddy'), 'in', 0), 'I\'m in');
  assert.equal(answerButtonText(p('heads_up'), 'seen', 4), 'Saw it too · 4');
  assert.equal(answerButtonText(p('ask'), 'same', 4), 'Me too');
});
test('alerts', () => {
  assert.equal(isFreshAlert(NOW - 5 * H, NOW), true);
  assert.equal(isFreshAlert(NOW - 6 * H, NOW), false);
  assert.equal(isFreshAlert(0, NOW), false);
  assert.deepEqual(liveArrivals(null, ['a']), []);
  assert.deepEqual(liveArrivals(new Set(['a']), ['a', 'b']), ['b']);
});
```

- [ ] **Step 2:** Run `node --experimental-strip-types --no-warnings --test shared/postCards.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the interfaces. `tagTime`: null when `!isPostLive`; under 1h whole minutes, at least 1; under 24h whole hours; else whole days. `rowCount`: null for 0, and for an `author` answer unless `own`.
- [ ] **Step 4:** Run `node --experimental-strip-types --no-warnings --test shared/*.test.ts`. Expected: all pass.
- [ ] **Step 5:** Commit `feat(shared): card rules for the social redesign`.

### Task 2: Icons and the pinned frame

**Files:**
- Modify: `web/scripts/make-icons.cjs` (NAMES), regenerate `web/components/mdi-paths.ts`
- Modify: `web/components/neighbarkhood/FilterFeed.tsx` (pinned wrapper, about line 190)

- [ ] **Step 1:** Add `walk hand-back-right eye party-popper check-circle-outline` to NAMES; run `node web/scripts/make-icons.cjs` from the repo root. Expected: `git diff --stat` shows only those additions in `mdi-paths.ts`.
- [ ] **Step 2:** Pinned wrapper classes become `space-y-1.5 rounded-[18px] border-[3px] border-amber-spine bg-gold-light p-1.5`.
- [ ] **Step 3:** In `web/`: `npx tsc --noEmit`. Expected: no output.
- [ ] **Step 4:** Commit `style(web): pinned posts match the app; add card icons`.

### Task 3: Web bark card

**Files:**
- Modify: `web/components/neighbarkhood/PostCard.tsx`
- Create: `web/components/neighbarkhood/CardParts.tsx`

**Interfaces:**
- Consumes: Task 1; `cardAnswers`, `cardActions`, `replyButtonLabel` from shared; `ActionMenu`.
- Produces (Tasks 5, 6 use these):
  - `Avatar({ src, name, size }: { src?: string; name: string; size: 40 | 28 })`
  - `Tag({ tone, label, icon }: { tone: TagTone | 'green'; label: string; icon?: IconName })`
  - `IconAction({ icon, label, count, pressed, disabled, onClick }: { icon: IconName; label: string; count?: number | null; pressed?: boolean; disabled?: boolean; onClick: () => void })`: `aria-label` is `label`, or `label, count`
  - `MoreButton({ label, onClick }: { label: string; onClick: () => void })`: pushed to the right, `aria-haspopup="dialog"`

- [ ] **Step 1:** Build `CardParts.tsx` to the Global Constraints.
- [ ] **Step 2:** Header: `Avatar` 40, name, meta `breed · age ago` (no time left here), `Tag` on the right with `TYPE_TONE` and `"{template label} · {tagTime}"`, label alone when `tagTime` is null or the post is closed. Compact cards use the same tag and weights.
- [ ] **Step 3:** Message and walk note become `font-normal text-[15px] leading-[1.45]`.
- [ ] **Step 4:** Primary button: `splitAnswers(offered).primary`, text from `answerButtonText`, amber for `seen`, pink otherwise; the owner's chat/pick/ending button is unchanged.
- [ ] **Step 5:** Icon row: `IconAction` for `rowKind` (same `answer(kind)` handler; disabled when not the primary), replies icon shown under today's condition with the count hidden when the viewer has blocks, `MoreButton` for everyone. It replaces the old bottom bar.
- [ ] **Step 6:** "⋯" items: today's `more` list plus each `splitAnswers(offered).menu` kind, labeled with `responseLabel`, icon `check` and label suffix ", chosen" when it is `mine`.
- [ ] **Step 7:** Keep the summary line under the message only for the owner, for `in`, and for `cheer`.
- [ ] **Step 8:** In `web/`: `npm run lint && npx tsc --noEmit`. Expected: clean.
- [ ] **Step 9:** Commit `feat(web): bark cards with dog header and icon row`.

### Task 4: iPhone bark card

**Files:**
- Modify: `mobile/components/neighbarkhood/PostCard.tsx`
- Create: `mobile/components/neighbarkhood/CardParts.tsx`

**Interfaces:** Same four components as Task 3 with `onPress` for `onClick` and `GlyphName` for `IconName`; `ActionSheet` for "⋯".

- [ ] **Step 1:** Build `CardParts.tsx`; message font `Nunito_400Regular`.
- [ ] **Step 2:** Apply Task 3 steps 2–7 to the iPhone card. Names use `numberOfLines={1}` with `flexShrink: 1`; at large text sizes the tag wraps under the name.
- [ ] **Step 3:** In `mobile/`: `npm run lint && npm run typecheck`. Expected: clean.
- [ ] **Step 4:** Commit `feat(mobile): bark cards with dog header and icon row`.

### Task 5: Replies

**Files:**
- Modify: `web/components/neighbarkhood/Replies.tsx`, `web/components/neighbarkhood/PostCard.tsx` (`ReportHuman`)
- Modify: `mobile/components/neighbarkhood/Replies.tsx`, `mobile/components/neighbarkhood/PostCard.tsx` (twin of `ReportHuman`)

**Interfaces:** Consumes `Avatar`, `MoreButton`.

- [ ] **Step 1:** Reply header: `Avatar` 28, name, time; regular-weight text.
- [ ] **Step 2:** Replace the "Report or block" and "Remove" buttons with a `MoreButton` (label "More options for {dog}’s reply") opening a menu with the items today's buttons offer, under the same conditions. No "⋯" when there are none (your own reply).
- [ ] **Step 3:** `ReportHuman` renders as a `MoreButton` too, so the "Who's in" list matches.
- [ ] **Step 4:** Run web and iPhone lint and typecheck. Expected: clean.
- [ ] **Step 5:** Commit `feat: reply menus behind ⋯`.

### Task 6: Howls

**Files:**
- Modify: `web/components/spots/HowlList.tsx`, `mobile/components/spots/HowlList.tsx`

**Interfaces:** Consumes `Avatar`, `Tag`, `IconAction`, `MoreButton`.

- [ ] **Step 1:** Header: `Avatar`, name, time; right side `Tag` "Wag" (`green`, `paw`) or "Growl" (`red`, `alert`). Howl and edit text regular weight.
- [ ] **Step 2:** Row: bone (`label` "Upvote", count `vote.upvotes`, pressed and pink when upvoted, disabled exactly as today), replies (count under today's blocks rule), `MoreButton`.
- [ ] **Step 3:** "⋯": own → Edit, Delete (danger); others → Report, Dispute. Same dialogs as today.
- [ ] **Step 4:** Howl replies: 28px header; "⋯" with Delete reply (own) or Report reply.
- [ ] **Step 5:** Lint and typecheck both. Expected: clean.
- [ ] **Step 6:** Commit `feat: howl cards with bone row and ⋯ menu`.

### Task 7: Lost-dog siren

**Files:**
- Modify: `web/components/LostAlertCard.tsx`, `web/app/globals.css`
- Modify: `mobile/components/LostAlertCard.tsx`, `mobile/components/neighbarkhood/FrontScreen.tsx`
- Create: `web/components/SirenBadge.tsx`, `mobile/components/SirenBadge.tsx`

**Interfaces:**
- Consumes: `isFreshAlert`, `liveArrivals`; existing `SirenIcon`.
- Produces: `SirenBadge({ live }: { live: boolean })`: 40px circle with `SirenIcon`; when `live`, swaps red fill/white icon with white fill/red icon, 1.2s cycle, eased.

- [ ] **Step 1:** Web: keyframes `lost-siren` (0–45% red, 55–100% white) with `ease-in-out infinite 1.2s`, disabled under `prefers-reduced-motion: reduce`.
- [ ] **Step 2:** iPhone: same with Reanimated; still when Reduce Motion is on.
- [ ] **Step 3:** Compact bar on both: red 3px border, pale red background, `SirenBadge` with `live={isFreshAlert(createdMs, Date.now())}` at the left; the full card's banner uses it too. Copy, "I'm helping" and the report menu are unchanged.
- [ ] **Step 4:** "Home safe": a one-time paw burst (web `animate-paw-burst`; iPhone a single Reanimated scale-in), none with reduce motion.
- [ ] **Step 5:** iPhone haptic: in `FrontScreen`, keep the set of alert ids (null until the first load finishes); on a change, if `liveArrivals` returns any while the screen is focused, one `Haptics.impactAsync(Light)`; add ids to the set so each buzzes once per session.
- [ ] **Step 6:** Lint and typecheck both. Expected: clean.
- [ ] **Step 7:** Commit `feat: red siren lost-dog alert`.

### Task 8: See it working

- [ ] **Step 1:** In `web/`: `npm run build`. Expected: success.
- [ ] **Step 2:** On the emulators (`TESTING-LOCAL.md` section 7, preview `web-emulators`): open Neighbarkhood, a Heads Up post, a place's howls and a lost alert. Check at 320px with a long dog name, signed in as the author and as a neighbor, and with reduce motion on.
- [ ] **Step 3:** The same on the iPhone simulator.
- [ ] **Step 4:** Stop the emulators.
- [ ] **Step 5:** Independent review of the branch, then report with screenshots. Push and open a pull request only when the owner asks.
