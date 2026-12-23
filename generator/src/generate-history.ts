import { generateMembers, type Member } from "./members.ts";
import { generateSiteHierarchy, type Node } from "./site-hierarchy.ts";
import { createRandom } from "./random.ts";
import { generateTickets, type Ticket } from "./tickets.ts";

export type { Member, Role } from "./members.ts";
export type { Level, Node } from "./site-hierarchy.ts";
export type { Category, State, Ticket } from "./tickets.ts";

export type History = Readonly<{
  nodes: ReadonlyArray<Node>;
  tickets: ReadonlyArray<Ticket>;
  members: ReadonlyArray<Member>;
}>;

/** One organisation's synthetic history: a pure function of its seed, never of the clock. */
export const generateHistory = (seed: number): History => {
  const random = createRandom(seed);
  const nodes = generateSiteHierarchy(random);
  // Drawn after the tickets, so that a seed's tickets do not depend on its members.
  const tickets = generateTickets(random, nodes);
  return { nodes, tickets, members: generateMembers(random, nodes) };
};
