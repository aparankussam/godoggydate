/** Discover's headline once every dog in range has had a swipe. `range` reads "within 25 mi", "in TX" or "near you". */
export function seenAllHeadline(count: number, range: string): string {
  return count === 1 ? `You’ve seen the only dog ${range}` : `You’ve seen all ${count} dogs ${range}`;
}
