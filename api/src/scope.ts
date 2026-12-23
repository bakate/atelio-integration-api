import { type SQL, sql } from "drizzle-orm";
import { node, type PERMISSIONS, ticket } from "./schema.ts";

export type Permission = (typeof PERMISSIONS)[number];

declare const authorized: unique symbol;

/** The branch a caller may read, by the id of its node. Only `authorize` makes one. */
export type Scope = Readonly<{ nodeId: number; [authorized]: true }>;

export const isInScope = ({ nodeId }: Scope): SQL =>
  sql`${ticket.nodeId} IN (
    SELECT id FROM ${node}
    WHERE path ^@ (SELECT path FROM ${node} WHERE id = ${nodeId})
  )`;

export type Caller = Readonly<{
  permissions: ReadonlyArray<Permission>;
  scopeNodeId: number;
}>;

export const authorize = (
  { permissions, scopeNodeId }: Caller,
  permission: Permission,
): Scope | undefined =>
  permissions.includes(permission)
    ? { nodeId: scopeNodeId } as Scope
    : undefined;
