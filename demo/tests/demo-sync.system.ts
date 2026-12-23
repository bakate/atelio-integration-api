import { apiKey, ticket } from "@atelio/api/schema";
import { startEntryPoint } from "@atelio/api/testing/v1";
import { generateHistory, type Ticket } from "@atelio/generator";
import { placeHistoryOn } from "@atelio/generator/place-history";
import { type DemoReport, runDemoSync } from "../src/demo-sync.ts";

const ORGANISATION_TOKEN = "demo-token";

type StoredVersion = Readonly<{
  id: number;
  state: string;
  updatedAt: string;
  deletedAt: string | null;
}>;

const instantOf = (time: string | null): string | null =>
  time && Temporal.Instant.from(time).toString({ smallestUnit: "millisecond" });

const versionOf = (
  { id, state, updatedAt, deletedAt }: StoredVersion | Ticket,
): string =>
  JSON.stringify([id, state, instantOf(updatedAt), instantOf(deletedAt)]);

/** The entry point with the real v1 behind it, both on a database of their own. */
export const createSystemUnderTest = async () => {
  // The generated organisation is node 1.
  const entryPoint = await startEntryPoint({
    organisationTokens: `1=${ORGANISATION_TOKEN}`,
  });
  const { database } = entryPoint;

  return {
    runDemoSync: (seed: number): Promise<DemoReport> =>
      runDemoSync(database, {
        entryPoint: entryPoint.url,
        organisationToken: ORGANISATION_TOKEN,
        seed,
      }),
    countTicketsChangedSinceTheSeed: async (seed: number): Promise<number> => {
      const { tickets } = placeHistoryOn(
        generateHistory(seed),
        Temporal.Now.plainDateISO("UTC"),
      );
      const seeded = new Set(tickets.map(versionOf));
      const stored = new Set(
        (await database.select().from(ticket)).map(versionOf),
      );
      return seeded.symmetricDifference(stored).size;
    },
    countApiKeys: (): Promise<number> => database.$count(apiKey),
    [Symbol.asyncDispose]: () => entryPoint[Symbol.asyncDispose](),
  };
};
