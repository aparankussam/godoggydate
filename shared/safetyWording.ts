// Who "Report or block" names: always the person, never the dog.

/** "Cinnamon" or "Cinnamon’s human" in, "Cinnamon’s human" out; '' when the name isn't known. */
export function humanName(name: string | null | undefined): string {
  const clean = name?.trim() ?? '';
  return !clean || /[’']s human$/.test(clean) ? clean : `${clean}’s human`;
}
