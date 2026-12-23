# Admin page: open and edit a business

Approved by the founder on 2026-12-23, from a mockup ("Build it"). Extends section 3 of
[the business booking design](2026-12-19-business-booking-design.md).

## Why

`/admin` could approve, send back, suspend and bring back a listing, and showed a summary.
Nobody could correct a live listing's name, city or state: the business's own page locks them and
says "Ask GoDoggyDate", and GoDoggyDate had no way to do it. Listings that were sent back vanished
from the page.

## What it does

- **The list.** Waiting for you, Live, Suspended, Sent back. A row opens the business. Flags on a row:
  no services or hours yet, a request that has waited 24 hours or more (those rows come first),
  notifications off. A sent-back listing shows the reason that was given.
- **One business.** Open its public page, copy its booking link, call it. Every field the business can
  set is editable in the business's own form, with name, city and state unlocked. The kind of business
  can be changed too, unless the listing is live. The business is notified of which fields changed.
- **Its bookings,** read only: the dog's name, the service, the time and the status.
- Approve, send back, suspend and bring back move onto the business's page.

## Approaches

1. **Reuse the business's form, with a founder-only save on the server** (picked). One form to keep right.
2. A separate admin editor. Twice the screens for the same fields.
3. Editing by hand in the Firebase console. Skips every check on phone numbers, hours and wording.

## Rules

- `adminUpdateBusiness` checks `admins/{uid}` first, then runs the same field checks as the business's own
  save. `updateBusiness` keeps its behavior, locks included.
- It refuses a save when the listing changed after the founder opened it (`updatedAtMs`): lists such as
  services are saved whole, so a stale save would undo what the business just added.
- Sniff Spots lists a place by city. When a live listing's city or state changes, the new city is added to its
  spot before the listing is saved, so a saved listing is never missing from its city. If that save is then refused,
  the spot keeps the new city. The old city stays too: members there may have added the place themselves.
- The kind of business decides which spot a listing is linked to, and bringing a listing back links it again.
  So it can be changed in any status but live. A listing that is edited while it is being approved or brought back
  is not put live: the spot was chosen from the version before the edit.
- The page loads again when it is opened, on the way back to the list and when its tab comes back into view, but not
  while a listing is being reviewed: new text could slip in just before Approve. The server refuses that approval.
- When someone else's change replaces what a person was typing in a section, the section says so, on both pages.
- An owner's details are shared only with the business they chose. The server sends the founder's page no owner
  name, phone, note or account id; the privacy page says what it does send. The terms say we may correct a listing.
- A sent-back listing whose account was deleted is not listed: nobody can send it again.
- Bookings already made keep the business name and phone they were made with, as they do today when a business
  changes its own phone.

## Left out

Adding a business for someone (its notifications have to reach its own phone), answering bookings for it, owners'
phone numbers and notes, charts, payments, search, and approving a sent-back listing before it is sent again.

## Release

Four functions: `adminUpdateBusiness` (new), `adminBusinesses` (its answer changes shape: `waiting` goes, `rejected`
and each listing's `bookings` come in), `adminBusinessAction` (bringing back checks the version it read) and
`updateBusiness` (it shares the field checks). Publish the website straight after: the old admin page can't read the new
answer. No rules or index change.
