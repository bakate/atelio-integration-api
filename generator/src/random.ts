/** Returns the next number of a seeded sequence, in [0, 1). */
export type Random = () => number;

/** The mulberry32 generator, written here so that no dependency update can change the history. */
export const createRandom = (seed: number): Random => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
};

// Both bounds included.
export const integerBetween = (
  random: Random,
  { minimum, maximum }: Readonly<{ minimum: number; maximum: number }>,
): number => minimum + Math.floor(random() * (maximum - minimum + 1));

export const pick = <Item>(random: Random, items: ReadonlyArray<Item>): Item =>
  items[integerBetween(random, { minimum: 0, maximum: items.length - 1 })];
