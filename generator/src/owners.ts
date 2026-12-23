import type { Member } from "./members.ts";
import { pick, type Random } from "./random.ts";
import type { Node } from "./site-hierarchy.ts";
import type { Ticket, UnownedTicket } from "./tickets.ts";

const teamLeadsByNode = (
  { nodes, members }: Readonly<
    { nodes: ReadonlyArray<Node>; members: ReadonlyArray<Member> }
  >,
): ReadonlyMap<number, ReadonlyArray<number>> => {
  const teamLeadsByZone = Map.groupBy(
    members.filter(({ role }) => role === "team_lead"),
    ({ nodeId }) => nodeId,
  );
  const zonesBySite = Map.groupBy(
    nodes.filter(({ level }) => level === "zone"),
    ({ parentId }) => parentId,
  );
  const zoneIdsOf = (node: Node): ReadonlyArray<number> => {
    switch (node.level) {
      case "zone":
        return [node.id];
      case "line":
        return node.parentId === null ? [] : [node.parentId];
      case "site":
        return (zonesBySite.get(node.id) ?? []).map(({ id }) => id);
      default:
        return [];
    }
  };
  return new Map(
    nodes.map((node) => [
      node.id,
      zoneIdsOf(node).flatMap((zoneId) =>
        (teamLeadsByZone.get(zoneId) ?? []).map(({ id }) => id)
      ),
    ]),
  );
};

export const giveOwners = (
  random: Random,
  { nodes, members, tickets }: Readonly<{
    nodes: ReadonlyArray<Node>;
    members: ReadonlyArray<Member>;
    tickets: ReadonlyArray<UnownedTicket>;
  }>,
): ReadonlyArray<Ticket> => {
  const teamLeads = teamLeadsByNode({ nodes, members });
  return tickets.map((ticket) => {
    const candidates = teamLeads.get(ticket.nodeId) ?? [];
    const owned = ticket.state !== "reported" && candidates.length > 0;
    return { ...ticket, ownerId: owned ? pick(random, candidates) : null };
  });
};
