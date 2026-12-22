/** One ticket version or tombstone, as a sync returned it. */
export type Collected = Readonly<{
  id: number;
  /** The update time of a ticket, or the deletion time of a tombstone. */
  version: string;
  deleted: boolean;
}>;

/** What the database holds in the division once the sync has ended. */
export type Truth = Readonly<{
  ticketIds: ReadonlySet<number>;
  tombstoneIds: ReadonlySet<number>;
}>;

export type Tally = Readonly<{
  lost: number;
  duplicated: number;
  ghost: number;
}>;

/** The ids a client holds after upserting each ticket and deleting each tombstone, in order. */
const copyAfter = (
  collected: ReadonlyArray<Collected>,
): ReadonlySet<number> => {
  const copy = new Set<number>();
  for (const { id, deleted } of collected) {
    if (deleted) copy.delete(id);
    else copy.add(id);
  }
  return copy;
};

/** The tickets returned more than once in the same version: a newer version is not a duplicate. */
const duplicatedIds = (
  collected: ReadonlyArray<Collected>,
): ReadonlySet<number> => {
  const seenVersions = new Set<string>();
  const duplicated = new Set<number>();
  for (const { id, version, deleted } of collected) {
    const key = JSON.stringify([id, version, deleted]);
    if (seenVersions.has(key)) duplicated.add(id);
    seenVersions.add(key);
  }
  return duplicated;
};

/** Counts the lost, duplicated and ghost tickets of one sync, as the glossary defines them. */
export const tallyAgainstTruth = (
  collected: ReadonlyArray<Collected>,
  { ticketIds, tombstoneIds }: Truth,
): Tally => {
  const returnedIds = new Set(collected.map(({ id }) => id));
  const copy = copyAfter(collected);
  return {
    lost: [...ticketIds].filter((id) => !returnedIds.has(id)).length,
    duplicated: duplicatedIds(collected).size,
    ghost: [...copy].filter((id) => tombstoneIds.has(id)).length,
  };
};
