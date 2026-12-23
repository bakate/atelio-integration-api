import { authenticate, generateApiKey } from "@atelio/api/api-keys";
import { ticket } from "@atelio/api/schema";
import { isNull } from "drizzle-orm";
import { openTestDatabase } from "@atelio/api/testing";
import { generateHistory } from "../src/generate-history.ts";
import { DEMONSTRATION_SEED, loadDemonstration } from "../src/load-history.ts";
import { placeHistoryOn } from "../src/place-history.ts";
import {
  PRODUCTION_API_KEYS,
  resetDemonstration,
} from "../src/reset-demonstration.ts";
import { readStoredHistory } from "./load-history.system.ts";

const TODAY = Temporal.PlainDate.from("2026-12-23");

type Secrets = Readonly<Record<string, string>>;

export const SECRETS: Secrets = Object.fromEntries(
  PRODUCTION_API_KEYS.map(({ secret }) => [secret, generateApiKey()]),
);

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;

  return {
    seededHistory: () =>
      placeHistoryOn(generateHistory(DEMONSTRATION_SEED), TODAY),
    givenVisitorsChangedTheShopFloor: async (): Promise<void> => {
      await loadDemonstration(database, {
        seed: DEMONSTRATION_SEED,
        today: TODAY,
      });
      await database.update(ticket).set({ state: "closed" });
      await database.delete(ticket);
    },
    resetWith: (secrets: Secrets) =>
      resetDemonstration(database, {
        today: TODAY,
        readSecret: (name) => secrets[name],
      }),
    readStoredHistory: () => readStoredHistory(database),
    countLiveTickets: () => database.$count(ticket, isNull(ticket.deletedAt)),
    whoTheKeyAuthenticates: async (key: string) => {
      const found = await authenticate(database, key);
      return found && {
        integrationClient: found.integrationClient,
        scopeNodeId: found.scopeNodeId,
        permissions: found.permissions,
      };
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
