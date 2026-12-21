import { type SQL, sql } from "drizzle-orm";
import { node, ticket } from "./schema.ts";

declare const authorized: unique symbol;

/** The branch an API key may read, by the id of its node. Only `authorize` makes one. */
export type Scope = Readonly<{ nodeId: number; [authorized]: true }>;

/**
 * Selects the tickets and tombstones attached to the scope's node or to any node beneath it.
 * An unknown node selects none.
 */
export const isInScope = ({ nodeId }: Scope): SQL =>
  sql`${ticket.nodeId} IN (
    SELECT id FROM ${node}
    WHERE path ^@ (SELECT path FROM ${node} WHERE id = ${nodeId})
  )`;
