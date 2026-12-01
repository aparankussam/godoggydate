// What coming back to a screen does with the list already on it.

/** Applies current blocks; a list scrolled past page one stays, so the member keeps their place and any reply draft. */
export function listOnReturn<L extends { blocked: Set<string>; paged?: boolean }>(list: L | null, blocked: Set<string>): { list: L | null; reload: boolean } {
  return { list: list && { ...list, blocked }, reload: !list?.paged };
}

/** A failed reload keeps the list only if this run had already applied the current blocks. */
export function listOnFailure<L>(list: L | null, blocksFresh: boolean): L | null {
  return blocksFresh ? list : null;
}
