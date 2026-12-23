import { calibrateDemonstrationZone } from "./demonstration-zone.ts";
import { generateHuddles, type Huddle } from "./huddles.ts";
import { generateMembers, type Member } from "./members.ts";
import { giveOwners } from "./owners.ts";
import { createRandom } from "./random.ts";
import { generateSiteHierarchy, type Node } from "./site-hierarchy.ts";
import { generateTickets, type Ticket } from "./tickets.ts";

export type { Huddle } from "./huddles.ts";
export type { Member, Role } from "./members.ts";
export type { Level, Node } from "./site-hierarchy.ts";
export type { Category, State, Ticket } from "./tickets.ts";

export type History = Readonly<{
  nodes: ReadonlyArray<Node>;
  tickets: ReadonlyArray<Ticket>;
  members: ReadonlyArray<Member>;
  huddles: ReadonlyArray<Huddle>;
}>;

// Every draw added since milestone 1 comes after its tickets', so that they stay the same.
const buildHistory = (seed: number) => {
  const random = createRandom(seed);
  const nodes = generateSiteHierarchy(random);
  const shopFloorTickets = generateTickets(random, nodes);
  const members = generateMembers(random, nodes);
  const unownedDemonstrationTickets = calibrateDemonstrationZone(random, {
    nodes,
    firstId: shopFloorTickets.length + 1,
  });
  const own = (tickets: typeof shopFloorTickets) =>
    giveOwners(random, { nodes, members, tickets });
  const milestone1Tickets = own(shopFloorTickets);
  const tickets = [
    ...milestone1Tickets,
    ...own(unownedDemonstrationTickets),
  ];
  return {
    milestone1Tickets,
    history: {
      nodes,
      tickets,
      members,
      huddles: generateHuddles({ nodes, tickets, members }),
    },
  };
};

/** One organisation's synthetic history: a pure function of its seed, never of the clock. */
export const generateHistory = (seed: number): History =>
  buildHistory(seed).history;

/**
 * The same history without the tickets that calibrate the demonstration zone's huddle: the shop floor
 * of milestone 1, on which demo-sync's counts rest.
 */
export const generateMilestone1History = (seed: number): History => {
  const { history, milestone1Tickets } = buildHistory(seed);
  return { ...history, tickets: milestone1Tickets };
};
