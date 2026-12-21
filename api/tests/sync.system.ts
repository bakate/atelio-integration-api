import { assertEquals, assertExists } from "@std/assert";
import { issueApiKey } from "../src/api-keys.ts";
import { createApp } from "../src/app.ts";
import {
  createSiteHierarchy,
  nodeIdOf,
  type NodeName,
  nodeNameOf,
  takeOnTicketOn,
} from "./site-hierarchy.ts";
import {
  openSharedTestDatabase,
  openTestDatabase,
  type TestDatabase,
} from "./test-database.ts";
import { V1_DOWN } from "./v1-service.ts";

type Change = Readonly<{ id: number; state?: string; deleted_at?: string }>;

type Page = Readonly<{
  key: string;
  status: number;
  changes: ReadonlyArray<Change>;
  /** Each change told by the node its ticket is on: "Site D: reported", "Site D: deleted". */
  collected: ReadonlyArray<string>;
  hasMore: boolean;
  cursor: string;
  /** What an error tells the data team. */
  error: string;
}>;

type Start = Readonly<{
  updated_after?: string;
  cursor?: string;
  limit?: string;
}>;

const describeChange = ({ id, state, deleted_at }: Change): string =>
  `${nodeNameOf(id)}: ${deleted_at ? "deleted" : state}`;

const createSystemOn = async (testDatabase: TestDatabase) => {
  const { database } = testDatabase;
  const { reportTicketOn, deleteTicketOn, leaveTombstoneOn } =
    await createSiteHierarchy(database);
  const app = createApp(database, V1_DOWN);

  const requestPage = async (key: string, start: Start): Promise<Page> => {
    const response = await app.request(
      `/v2/tickets?${new URLSearchParams(start)}`,
      { headers: { Authorization: `Bearer ${key}` } },
    );
    const body = await response.json();
    const changes: ReadonlyArray<Change> = body.data ?? [];
    return {
      key,
      status: response.status,
      changes,
      collected: changes.map(describeChange),
      hasMore: body.has_more,
      cursor: body.next_cursor,
      error: body.detail,
    };
  };

  const continueSync = ({ key, cursor }: Page): Promise<Page> =>
    requestPage(key, { cursor, limit: "2" });

  return {
    reportTicketOn,
    deleteTicketOn,
    leaveTombstoneOn,
    takeOnTicketOn: (name: NodeName) => takeOnTicketOn(database, name),
    /** Reads the first page of a sync, of two changes unless told otherwise. */
    startSync: async (scope: NodeName, start: Start = {}): Promise<Page> => {
      const issued = await issueApiKey(database, {
        integrationClient: "BI",
        permissions: ["tickets:read"],
        scopeNodeId: nodeIdOf(scope),
      });
      assertExists(issued);
      return requestPage(issued.key, { limit: "2", ...start });
    },
    /** Reads one more page, from the cursor of the one before. */
    continueSync,
    /** Reads every page left, and tells all that they returned. */
    followToEnd: async (page: Page): Promise<Page> => {
      const collected: Array<string> = [];
      let latest = page;
      do {
        latest = await continueSync(latest);
        assertEquals(latest.status, 200, latest.error);
        collected.push(...latest.collected);
      } while (latest.hasMore);
      return { ...latest, collected };
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};

export const createSystemUnderTest = async () =>
  createSystemOn(await openTestDatabase());

/** The same system, where a change can stay uncommitted while others are made and read. */
export const createConcurrentSystemUnderTest = async () => {
  const testDatabase = await openSharedTestDatabase();
  return {
    ...await createSystemOn(testDatabase),
    takeOnTicketWithoutCommitting: async (name: NodeName) => {
      const { database, commit } = await testDatabase.openTransaction();
      await takeOnTicketOn(database, name);
      return { commit };
    },
  };
};
