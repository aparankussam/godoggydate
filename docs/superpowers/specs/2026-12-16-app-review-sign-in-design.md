# App Review sign-in: design

Approved December 16, 2026 ("sealed demo town", then "do till step 4").

## Why

App Review needs to get into the app and see it working: a finished profile, dogs to WOOF, a match with a chat, Neighbarkhood posts and a Pack Day. Sign-in is Apple or Google only, and a fresh account sees an empty town. A Google demo account can trip Google's "Verify it's you" check on the reviewer's device, which has caused 2.1(a) rejections.

## Goals

- A reviewer enters one code and lands in a working demo world on the iPhone.
- The demo world is sealed. Real members never see demo dogs, posts or Pack Days, and the reviewer never sees or reaches real members.
- Deleting the demo account works like any account, and the next sign-in builds it again.
- Turning it off is one setting.

## Non-goals and anti-goals

- No sign-in for the reviewer on the website.
- No Email/Password provider. It stays off in Firebase.
- Anti-goal: anything that lets the code reach real members, or a code that lives in the repo. The repository is public.

## Approaches

1. **Sealed by account ID and a locked town (picked).** Demo accounts have IDs that start with `appreview_`. Discover filters by ID on both sides, the rules allow swipes only within one world, and a demo account's dog can't leave the demo town. Everything else in the app (posts, Pack Days, lost alerts, spots) already takes its city from the dog profile.
2. **A flag on every document, filtered on every screen.** More code in more places, and one missed screen leaks.
3. **Open account.** Anyone holding the code could reach real members.

## Design

- **Sign-in:** `POST /api/auth/app-review` on the website, with `{ code }`.
  - It checks the code against `APP_REVIEW_CODE` on Vercel. A missing code, or one under 16 characters, means the feature is off (503).
  - The comparison is timing-safe and ignores case, spaces and dashes (iOS capitalises a typed code's first letter). Each IP gets 5 tries a minute.
  - It builds or repairs the demo world, then returns a Firebase custom token for `appreview_reviewer`.
  - The iPhone signs in with that token.
- **iPhone:** a small "App Review sign-in" link under the sign-in buttons asks for the code. The 18+ box must be ticked, as for Apple and Google.
- **Demo world** (built only where missing, on every sign-in):
  - Sign-in accounts for the reviewer and three demo dogs. Without them, the server deletes the dog profiles as orphans.
  - 12 photos in Storage under `appReview/photos/`.
  - The demo dogs, plus the reviewer's finished profile in the made-up town of Barkhaven, NV.
  - Likes from two demo dogs, so a WOOF makes a match.
  - A match with the third dog, with a short chat.
  - Two live Neighbarkhood posts and one upcoming Pack Day, replaced when they expire.
- **Real-account checks:** the Firestore and Storage rules and the website's AI and sighting routes accept a custom-token sign-in whose ID starts with `appreview_`. Only the server can mint those.
- **Sealing:**
  - Discover on iPhone and web shows only dogs from the viewer's own world.
  - Rules: a swipe's two IDs must be in the same world, so no cross-world match, chat or rating.
  - Rules: a demo account can't change its dog's city, state, coordinates or place name. The iPhone keeps them when saving.
  - Pack Days: the upcoming list on iPhone and web shows only the viewer's own world, since its "other cities" section spans every city.
  - Functions: demo accounts never get a Founding number, and RSVPs and group joins across worlds are refused.
  - Lost alerts: a pin reaches members by distance, whatever their town, so its pushes (and the found-dog thank-you) skip the other world.
  - Rules: only demo accounts may set their city to Barkhaven. The city feed, its digest and Pack Groups go by city name, so a real member there would join the demo world.
  - The 3-day wait before posting in the Neighbarkhood doesn't apply to demo accounts, which are new on every review.
- **Off switch:** remove `APP_REVIEW_CODE` from Vercel. That stops new sign-ins; deleting the `appreview_reviewer` user also signs out phones already in.

## My calls

- The demo dogs use Kaju photos, the only dog photos in the repo. Swap the files in `web/public/app-review/` to change them.
- Barkhaven is fictional, with coordinates in empty central Nevada.
- The demo dogs are all dachshunds, to match the photos.
- Residual gaps, all needing the code plus a modified app or a known document ID:
  - Reply to a real post.
  - Suggest a real place as a spot.
  - Set another city on a lost alert.
