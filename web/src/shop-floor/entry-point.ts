import { z } from "zod";
import { LOCAL_ENTRY_POINT_URL } from "../local.ts";
import { GIVE_UP_AFTER_SECONDS } from "./opening.ts";

const EntryPointUrl = z
  .url({
    protocol: /^https?$/,
    error: "VITE_ENTRY_POINT_URL must be the HTTP URL of the entry point.",
  })
  .default(LOCAL_ENTRY_POINT_URL);

const ENTRY_POINT_URL = EntryPointUrl.parse(
  import.meta.env.VITE_ENTRY_POINT_URL,
);

// The app holds no credential yet: the description of v2 is public, and answers once the entry
// point has started.
const WAKE_UP_PATH = "/v2/openapi.json";

export type WakeUp = Readonly<{ outcome: "ready" | "failed" }>;

export const wakeTheShopFloor = async (): Promise<WakeUp> => {
  const giveUp = new AbortController();
  const timeout = setTimeout(
    () => giveUp.abort(),
    GIVE_UP_AFTER_SECONDS * 1000,
  );
  try {
    const answer = await fetch(new URL(WAKE_UP_PATH, ENTRY_POINT_URL), {
      signal: giveUp.signal,
    });
    await answer.body?.cancel();
    return { outcome: answer.ok ? "ready" : "failed" };
  } catch {
    return { outcome: "failed" };
  } finally {
    clearTimeout(timeout);
  }
};
