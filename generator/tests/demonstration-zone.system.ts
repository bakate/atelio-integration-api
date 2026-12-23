import { HUDDLES_RUN, readCurrentHuddle } from "@atelio/api/huddles";
import { authorize } from "@atelio/api/scope";
import { openTestDatabase } from "@atelio/api/testing";
import { generateHistory } from "../src/generate-history.ts";
import { findDemonstrationZone } from "../src/demonstration-zone.ts";
import { loadHistory } from "../src/load-history.ts";
import { placeHistoryOn } from "../src/place-history.ts";
import { HISTORY_END } from "../src/tickets.ts";

const HISTORY_TODAY = Temporal.Instant.fromEpochMilliseconds(HISTORY_END);

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;

  const readDemonstrationHuddle = async (
    { seed, today }: Readonly<{ seed: number; today?: string }>,
  ) => {
    const generated = generateHistory(seed);
    const placedOn = today === undefined
      ? undefined
      : Temporal.PlainDate.from(today);
    await loadHistory(
      database,
      placedOn ? placeHistoryOn(generated, placedOn) : generated,
    );
    const scope = authorize({
      permissions: [HUDDLES_RUN],
      scopeNodeId: findDemonstrationZone(generated.nodes).id,
    }, HUDDLES_RUN);
    if (!scope) throw new Error("A team lead runs huddles");
    const huddle = await readCurrentHuddle(database, {
      scope,
      now: placedOn
        ? placedOn.toZonedDateTime("UTC").toInstant()
        : HISTORY_TODAY,
    });
    return {
      new: huddle.new.length,
      stalled: huddle.stalled.length,
      verificationDue: huddle.verification_due.length,
      deleted: huddle.deleted.length,
      toReview: huddle.new.length + huddle.stalled.length +
        huddle.verification_due.length + huddle.deleted.length,
      others: huddle.other_count,
    };
  };

  return {
    readDemonstrationHuddle,
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
