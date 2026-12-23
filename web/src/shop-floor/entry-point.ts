import { z } from "zod";
import { callV2 } from "../entry-point/v2.ts";
import { GIVE_UP_AFTER_SECONDS } from "./opening.ts";

// The wake-up holds no credential: the description of v2 is public, and answers once the entry
// point has started.
const WAKE_UP_PATH = "/v2/openapi.json";

export type WakeUp = Readonly<{ outcome: "ready" | "failed" }>;

export const wakeTheShopFloor = async (): Promise<WakeUp> => {
  const giveUp = new AbortController();
  const timeout = setTimeout(
    () => giveUp.abort(),
    GIVE_UP_AFTER_SECONDS * 1000,
  );
  const answer = await callV2({
    path: WAKE_UP_PATH,
    schema: z.unknown(),
    signal: giveUp.signal,
  });
  clearTimeout(timeout);
  return { outcome: answer.outcome === "answered" ? "ready" : "failed" };
};
