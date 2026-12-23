import { assertExists } from "@std/assert";
import { type Caller, createCallers } from "./callers.ts";
import {
  createSiteHierarchy,
  nodeIdOf,
  type NodeName,
  takeOnTicketOn,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  const { reportTicketOn, deleteTicketOn, leaveTombstoneOn } =
    await createSiteHierarchy(database);
  const { connectClient } = createCallers(database);

  const requestTicket = async (
    { client, id, knownETag }: Readonly<
      { client: Caller; id: string; knownETag?: string }
    >,
  ) => {
    const response = await client.request(`/v2/tickets/${id}`, {
      headers: knownETag ? { "If-None-Match": knownETag } : {},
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
      const client = await connectClient({ scope });
      return {
        readTicketOn: (name: NodeName | "Unknown") =>
          requestTicket({ client, id: String(nodeIdOf(name)) }),
        readTicketAgain: (
          name: NodeName,
          { etag }: Readonly<{ etag?: string }>,
        ) => {
          assertExists(etag);
          return requestTicket({
            client,
            id: String(nodeIdOf(name)),
            knownETag: etag,
          });
        },
        readTicketByIdentity: (id: string) => requestTicket({ client, id }),
      };
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
