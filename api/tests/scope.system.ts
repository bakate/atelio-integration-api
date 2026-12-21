import { eq } from "drizzle-orm";
import { node, ticket } from "../src/schema.ts";
import { isInScope } from "../src/scope.ts";
import {
  createSiteHierarchy,
  nodeIdOf,
  type NodeName,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  const { reportTicketOnEveryNode, leaveTombstoneOn } =
    await createSiteHierarchy(database);

  return {
    reportTicketOnEveryNode,
    leaveTombstoneOn,
    /** Tells the tickets and tombstones of a scope by the node each is on. */
    selectScope: async (
      name: NodeName | "Unknown",
    ): Promise<ReadonlyArray<string>> => {
      const rows = await database
        .select({ name: node.name })
        .from(ticket)
        .innerJoin(node, eq(node.id, ticket.nodeId))
        .where(isInScope(nodeIdOf(name)));
      return rows.map((row) => row.name).toSorted();
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
