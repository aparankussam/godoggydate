# Redesign Stage 2: Faces and Reply Preview

**Spec:** `docs/superpowers/specs/2026-12-05-social-cards-redesign-design.md`, section 4.

**Goal:** a walk shows who's in as a photo stack; a feed card shows its newest reply.

## Decisions

- Faces: up to 3 photos (22px, paw fallback) and "+N"; the line names up to 2 dogs ("Biscuit, Rex and 1 more are in"). Uses the dog cards the post already loads, so no new reads.
- Preview: every list card with replies (compact ones too, since All is compact), not the post page, which lists them all.
- Newest reply: `orderBy createdAtMs desc, limit 1`. A member with blocks reads up to 5, to skip a blocked member's reply; if all 5 are blocked, no preview.
- The photo needs the replier's dog card: one more read beside the reply.
- "Made when the card is shown": when the card mounts.
- "See all N" only above 1; with blocks the count is hidden ("See all replies").
- No rules, index or Cloud Function change.

## Tasks

1. `shared/feedFaces.ts` + test (first): `whosInStack`, `previewReadLimit`, `seeAllText`.
2. `loadNewestReply` in `web/lib/cityFeed.ts` and `mobile/lib/cityFeed.ts`.
3. `FeedFaces.tsx` (`WhosIn`, `ReplyPreview`) on web and iPhone; use both in `PostCard.tsx`.
4. Checks, then see it on the emulators (web and simulator).
