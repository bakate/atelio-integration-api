import { assertExists } from "@std/assert";
import { issueApiKey } from "../src/api-keys.ts";
import { createApp } from "../src/app.ts";
import {
  createSiteHierarchy,
  nodeIdOf,
  type NodeName,
  takeOnTicketOn,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";
import { TEST_SETTINGS } from "./settings.ts";

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  const { reportTicketOn, deleteTicketOn, leaveTombstoneOn } =
    await createSiteHierarchy(database);
  const app = createApp(database, TEST_SETTINGS);

  const requestTicket = async (
    { key, id, knownETag }: Readonly<
      { key: string; id: string; knownETag?: string }
    >,
  ) => {
    const response = await app.request(`/v2/tickets/${id}`, {
      headers: {
        Authorization: `Bearer ${key}`,
        ...(knownETag ? { "If-None-Match": knownETag } : {}),
      },
    });
    const text = await response.text();
    return {
      status: response.status,
      etag: response.headers.get("ETag") ?? undefined,
      text,
      body: text ? JSON.parse(text) : undefined,
    };
  };

  return {
    reportTicketOn,
    deleteTicketOn,
    leaveTombstoneOn,
    takeOnTicketOn: (name: NodeName) => takeOnTicketOn(database, name),
    connectClient: async ({ scope }: Readonly<{ scope: NodeName }>) => {
      const issued = await issueApiKey(database, {
        integrationClient: "BI",
        permissions: ["tickets:read"],
        scopeNodeId: nodeIdOf(scope),
      });
      assertExists(issued);
      const { key } = issued;
      return {
        readTicketOn: (name: NodeName | "Unknown") =>
          requestTicket({ key, id: String(nodeIdOf(name)) }),
        readTicketAgain: (
          name: NodeName,
          { etag }: Readonly<{ etag?: string }>,
        ) => {
          assertExists(etag);
          return requestTicket({
            key,
            id: String(nodeIdOf(name)),
            knownETag: etag,
          });
        },
        readTicketByIdentity: (id: string) => requestTicket({ key, id }),
      };
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
