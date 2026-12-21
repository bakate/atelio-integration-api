import { type SQL, sql } from "drizzle-orm";
import { node, ticket } from "./schema.ts";

/**
 * Selects the tickets and tombstones attached to the scope's node or to any node beneath it.
 * An unknown node selects none.
 */
export const isInScope = (scopeNodeId: number): SQL =>
  sql`${ticket.nodeId} IN (
    SELECT id FROM ${node}
    WHERE path ^@ (SELECT path FROM ${node} WHERE id = ${scopeNodeId})
  )`;
