import type { ROLES } from "@atelio/api/schema";
import { integerBetween, pick, type Random } from "./random.ts";
import type { Node } from "./site-hierarchy.ts";

export type Role = (typeof ROLES)[number];

export type Member = Readonly<{
  id: number;
  nodeId: number;
  name: string;
  role: Role;
}>;

const FIRST_NAMES: ReadonlyArray<string> = [
  "Alex",
  "Camille",
  "Charlie",
  "Dominique",
  "Eden",
  "Jade",
  "Lou",
  "Maxime",
  "Morgan",
  "Noa",
  "Robin",
  "Sacha",
];
const LAST_NAMES: ReadonlyArray<string> = [
  "Bernard",
  "Dubois",
  "Fontaine",
  "Garnier",
  "Lambert",
  "Leroy",
  "Martin",
  "Mercier",
  "Moreau",
  "Petit",
  "Roux",
  "Vincent",
];

type Staffing = Readonly<{
  role: Role;
  count: Readonly<{ minimum: number; maximum: number }>;
}>;

const STAFFING = {
  zone: { role: "team_lead", count: { minimum: 1, maximum: 1 } },
  line: { role: "operator", count: { minimum: 2, maximum: 3 } },
} as const satisfies Partial<Record<Node["level"], Staffing>>;

const isStaffed = (level: Node["level"]): level is keyof typeof STAFFING =>
  level in STAFFING;

const syntheticName = (random: Random): string =>
  `${pick(random, FIRST_NAMES)} ${pick(random, LAST_NAMES)}`;

const staff = (
  random: Random,
  { node, staffing: { role, count } }: Readonly<
    { node: Node; staffing: Staffing }
  >,
): ReadonlyArray<Omit<Member, "id">> =>
  Array.from({ length: integerBetween(random, count) }, () => ({
    nodeId: node.id,
    name: syntheticName(random),
    role,
  }));

export const generateMembers = (
  random: Random,
  nodes: ReadonlyArray<Node>,
): ReadonlyArray<Member> =>
  nodes
    .flatMap((node) =>
      isStaffed(node.level)
        ? staff(random, { node, staffing: STAFFING[node.level] })
        : []
    )
    .map((member, index) => ({ id: index + 1, ...member }));
