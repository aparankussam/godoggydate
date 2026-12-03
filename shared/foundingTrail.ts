// shared/foundingTrail.ts
// The few spots shown around the next founding number on the homepage: up to
// three already taken, yours, and two behind you.

/** `number` is the next one to be given out; `end` is the last in this stage. */
export function pawTrail(number: number, end: number): { numbers: number[]; more: number } {
  const first = Math.max(1, number - 3);
  const last = Math.min(end, number + 2);
  return {
    numbers: Array.from({ length: last - first + 1 }, (_, i) => first + i),
    more: end - last,
  };
}
