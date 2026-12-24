import { vi } from "vitest";

// IndexedDB schedules its work outside the faked timers: the draft is kept in real turns of the loop.
export const FAKED_TIMERS = [
  "setTimeout",
  "clearTimeout",
  "performance",
] as const;
const TURNS_TO_KEEP_A_DRAFT = 20;
const realSetTimeout = globalThis.setTimeout;

export const nextTurns = async () => {
  for (let turn = 0; turn < TURNS_TO_KEEP_A_DRAFT; turn += 1) {
    await new Promise((resolve) => realSetTimeout(resolve, 0));
    await vi.advanceTimersByTimeAsync(0);
  }
};
