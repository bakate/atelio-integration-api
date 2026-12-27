import { eq } from "drizzle-orm";
import type { Database } from "../src/database.ts";
import type { Role } from "../src/members.ts";
import { member, node, ticket } from "../src/schema.ts";

type StoredNode = typeof node.$inferSelect;

// Ids 2 and 20, then 3 and 30, so that a branch confused with its text prefix
// would show.
const SITE_HIERARCHY = [
  {
    id: 1,
    parentId: null,
    level: "organisation",
    path: "1/",
    name: "Organisation",
  },
  { id: 2, parentId: 1, level: "division", path: "1/2/", name: "Dairy" },
  { id: 3, parentId: 2, level: "site", path: "1/2/3/", name: "Dairy > Site A" },
  {
    id: 4,
    parentId: 3,
    level: "zone",
    path: "1/2/3/4/",
    name: "Dairy > Site A > Packaging",
  },
  {
    id: 5,
    parentId: 4,
    level: "line",
    path: "1/2/3/4/5/",
    name: "Dairy > Site A > Packaging > Line 1",
  },
  {
    id: 6,
    parentId: 4,
    level: "line",
    path: "1/2/3/4/6/",
    name: "Dairy > Site A > Packaging > Line 2",
  },
  { id: 20, parentId: 1, level: "division", path: "1/20/", name: "Bakery" },
  {
    id: 21,
    parentId: 20,
    level: "site",
    path: "1/20/21/",
    name: "Bakery > Site C",
  },
  { id: 22, parentId: 1, level: "site", path: "1/22/", name: "Site D" },
  {
    id: 30,
    parentId: 2,
    level: "site",
    path: "1/2/30/",
    name: "Dairy > Site B",
  },
] as const satisfies ReadonlyArray<StoredNode>;

const UNKNOWN_NODE_ID = 999;

const lookUp = <Key, Value>(
  values: ReadonlyMap<Key, Value>,
  key: Key,
): Value => {
  const value = values.get(key);
  if (value === undefined) {
    throw new Error(`The site hierarchy has no node ${key}`);
  }
  return value;
};

export type NodeName = (typeof SITE_HIERARCHY)[number]["name"];

const nodeIds = new Map<NodeName | "Unknown", number>([
  ...SITE_HIERARCHY.map(({ id, name }) => [name, id] as const),
  ["Unknown", UNKNOWN_NODE_ID],
]);

export const nodeIdOf = (name: NodeName | "Unknown"): number =>
  lookUp(nodeIds, name);

const nodeNames = new Map<number, NodeName>(
  SITE_HIERARCHY.map(({ id, name }) => [id, name]),
);

export const nodeNameOf = (id: number): NodeName => lookUp(nodeNames, id);

export const takeOnTicketOn = async (
  database: Database,
  name: NodeName,
): Promise<void> => {
  await database.update(ticket).set({ state: "taken_on" })
    .where(eq(ticket.id, nodeIdOf(name)));
};

export type EnrolledMember = Readonly<{ id: number }>;

export const MEMBER_NAME = "Camille Martin";

export const enrolMember = async (
  database: Database,
  { role, node, name = MEMBER_NAME }: Readonly<
    { role: Role; node: NodeName; name?: string }
  >,
): Promise<EnrolledMember> => {
  const [enrolled] = await database.insert(member).values({
    name,
    role,
    nodeId: nodeIdOf(node),
  }).returning({ id: member.id });
  return enrolled;
};

export const createSiteHierarchy = async (database: Database) => {
  await database.insert(node).values([...SITE_HIERARCHY]);

  const reportTicketOn = async (
    name: NodeName,
    updatedAt = "2026-09-01T08:00:00Z",
  ): Promise<void> => {
    const id = nodeIdOf(name);
    await database.insert(ticket).values({
      id,
      nodeId: id,
      category: "safety",
      title: "Guard rail missing",
      state: "reported",
      reportedAt: "2026-09-01T08:00:00Z",
      updatedAt,
    });
  };

  const deleteTicketOn = async (name: NodeName): Promise<void> => {
    await database.delete(ticket).where(eq(ticket.id, nodeIdOf(name)));
  };

  return {
    reportTicketOn,
    deleteTicketOn,
    reportTicketOnEveryNode: async (): Promise<void> => {
      for (const { name } of SITE_HIERARCHY) await reportTicketOn(name);
    },
    leaveTombstoneOn: async (name: NodeName): Promise<void> => {
      await reportTicketOn(name);
      await deleteTicketOn(name);
    },
  };
};
