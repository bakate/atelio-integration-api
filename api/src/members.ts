import { asc, eq, sql } from "drizzle-orm";
import type { Database } from "./database.ts";
import { member, node, type ROLES } from "./schema.ts";
import type { Caller, Permission } from "./scope.ts";

export type Role = (typeof ROLES)[number];

export const ROLE_PERMISSIONS = {
  operator: ["tickets:read", "tickets:report"],
  team_lead: [
    "tickets:read",
    "tickets:report",
    "tickets:take-on",
    "tickets:resolve",
    "tickets:verify",
    "huddles:run",
  ],
} as const satisfies Record<Role, ReadonlyArray<Permission>>;

export type Member = Readonly<{
  id: number;
  name: string;
  role: Role;
  branch: Readonly<
    {
      nodeId: number;
      level: (typeof node.level.enumValues)[number];
      name: string;
    }
  >;
}>;

const selectMembers = (database: Database) =>
  database.select({
    id: member.id,
    name: member.name,
    role: member.role,
    branch: { nodeId: node.id, level: node.level, name: node.name },
  }).from(member)
    .innerJoin(node, eq(node.id, member.nodeId));

export const findMember = async (
  database: Database,
  id: number,
): Promise<Member | undefined> => {
  const [found] = await selectMembers(database).where(eq(member.id, id));
  return found;
};

const DEMONSTRATION_ZONE_PATH = sql`(
  SELECT path FROM ${node} WHERE level = 'zone' ORDER BY id LIMIT 1
)`;

// A zone's path is a prefix of its lines' paths, so its team lead comes before its operators.
export const listMembersToPick = (
  database: Database,
): Promise<ReadonlyArray<Member>> =>
  selectMembers(database)
    .where(sql`${node.path} ^@ ${DEMONSTRATION_ZONE_PATH}`)
    .orderBy(asc(node.path), asc(member.id));

export const memberAsCaller = ({ role, branch }: Member): Caller => ({
  permissions: ROLE_PERMISSIONS[role],
  scopeNodeId: branch.nodeId,
});

export const describeMember = ({ id, name, role, branch }: Member) => ({
  id,
  name,
  role,
  permissions: ROLE_PERMISSIONS[role],
  branch: { node_id: branch.nodeId, level: branch.level, name: branch.name },
});
