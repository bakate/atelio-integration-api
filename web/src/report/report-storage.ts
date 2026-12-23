import { createStore, get, set, type UseStore } from "idb-keyval";
import { z } from "zod";
import { CATEGORIES } from "../shop-floor/categories.ts";
import { REFUSALS } from "./reports.ts";
import {
  type Reporting,
  reportingToKeep,
  restoreReporting,
} from "./send-queue.ts";

const Report = z.object({
  idempotencyKey: z.string(),
  nodeId: z.number(),
  category: z.enum(CATEGORIES),
  title: z.string(),
  description: z.string(),
});

const Draft = Report.extend({ category: z.enum(CATEGORIES).exactOptional() });

const Refusal = z.enum(REFUSALS);

const KeptReporting: z.ZodType<Reporting> = z.object({
  draft: Draft,
  notice: z
    .discriminatedUnion("state", [
      z.object({ state: z.literal("sending"), report: Report }),
      z.object({ state: z.literal("refused"), refusal: Refusal }),
    ])
    .exactOptional(),
  queue: z.array(
    z.discriminatedUnion("state", [
      z.object({ state: z.enum(["waiting", "sending"]), report: Report }),
      z.object({
        state: z.literal("refused"),
        report: Report,
        refusal: Refusal,
      }),
    ]),
  ),
});

let store: UseStore | undefined;

const reportingStore = (): UseStore => {
  store ??= createStore("atelio", "reporting");
  return store;
};

export const resumeKeptReporting = async (
  memberId: number,
): Promise<Reporting | undefined> => {
  try {
    const kept = KeptReporting.safeParse(await get(memberId, reportingStore()));
    return kept.success ? restoreReporting(kept.data) : undefined;
  } catch {
    return undefined;
  }
};

export const keepReporting = async (
  memberId: number,
  reporting: Reporting,
): Promise<void> => {
  await set(memberId, reportingToKeep(reporting), reportingStore()).catch(
    () => undefined,
  );
};
