// shared/careNotes.ts
// The owner's private notes on the care sheet, stored at
// dogs/{dogId}/careNotes/sheet (never on the dog doc, which every signed-in
// user can read). The same keys and limits are enforced in firestore.rules.
//
// No imports, so web, mobile and `node --test` can all use it.

export const CARE_NOTE_FIELDS = [
  { key: 'feeding', label: 'Feeding', limit: 500, hint: 'Food, amounts, times, treats' },
  { key: 'walks', label: 'Walks and potty', limit: 500, hint: 'When, how long, leash habits' },
  { key: 'meds', label: 'Meds and allergies', limit: 500, hint: 'Doses, times, things to avoid' },
  { key: 'vet', label: 'Vet and emergency contact', limit: 300, hint: 'Names and phone numbers' },
  { key: 'other', label: 'Anything else', limit: 800, hint: 'Bedtime, fears, house rules' },
] as const;

export type CareNotes = Partial<Record<(typeof CARE_NOTE_FIELDS)[number]['key'], string>>;

/** Only the known fields, trimmed and cut to their limit; empty ones are left
 *  out, so an empty field is neither stored nor printed. */
export function cleanCareNotes(raw: unknown): CareNotes {
  const source = (raw ?? {}) as Record<string, unknown>;
  const notes: CareNotes = {};
  for (const { key, limit } of CARE_NOTE_FIELDS) {
    const value = source[key];
    const text = typeof value === 'string' ? value.trim().slice(0, limit) : '';
    if (text) notes[key] = text;
  }
  return notes;
}

/**
 * Whose notes a care sheet shows, and whether the viewer may edit them. A
 * profile that lists the viewer as a household member is someone else's dog
 * (read only, found by its ownerId); any other profile on a care sheet is the
 * viewer's own, which a just-saved copy may hold without an ownerId.
 */
export function careSheetTarget(
  profile: { ownerId?: string; householdMemberIds?: string[] },
  viewerUid: string | null | undefined,
): { dogId: string | null; canEdit: boolean } {
  if (!viewerUid) return { dogId: null, canEdit: false };
  if (profile.householdMemberIds?.includes(viewerUid)) return { dogId: profile.ownerId ?? null, canEdit: false };
  return { dogId: viewerUid, canEdit: true };
}
