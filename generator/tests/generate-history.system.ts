import { encodeHex } from "@std/encoding";
import {
  generateHistory,
  generateMilestone1History,
  type History,
  type Level,
  type Node,
  type Role,
} from "../src/generate-history.ts";
import { placeHistoryOn } from "../src/place-history.ts";

const DAY = 24 * 60 * 60 * 1000;

const distinct = (items: ReadonlyArray<string>): ReadonlyArray<string> =>
  [...new Set(items)].toSorted();

const describeSiteHierarchy = (nodes: ReadonlyArray<Node>) => {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const parentIds = new Set(nodes.map((node) => node.parentId));

  return {
    countAt: (level: Level): number =>
      nodes.filter((node) => node.level === level).length,
    levelsBeneath: (level: Level): ReadonlyArray<string> =>
      distinct(
        nodes
          .filter(({ parentId }) =>
            parentId !== null && nodesById.get(parentId)?.level === level
          )
          .map((node) => node.level),
      ),
    levelsWithNothingBeneath: distinct(
      nodes.filter((node) => !parentIds.has(node.id)).map((node) => node.level),
    ),
    nodesOutsideTheirParentsBranch: nodes.filter(({ id, parentId, path }) => {
      const parentPath = parentId === null ? "" : nodesById.get(parentId)?.path;
      return path !== `${parentPath}${id}/`;
    }),
  };
};

const describeTickets = ({ nodes, tickets }: History) => {
  const nodeIds = new Set(nodes.map((node) => node.id));
  const reportTimes = tickets.map((ticket) =>
    Temporal.Instant.from(ticket.reportedAt).epochMilliseconds
  );
  const live = tickets.filter((ticket) => ticket.deletedAt === null);
  const tombstones = tickets.filter((ticket) => ticket.deletedAt !== null);

  return {
    daysOfReports: Math.ceil(
      (Math.max(...reportTimes) - Math.min(...reportTimes)) / DAY,
    ),
    onUnknownNodes: tickets.filter((ticket) => !nodeIds.has(ticket.nodeId)),
    states: distinct(live.map((ticket) => ticket.state)),
    statesWhenDeleted: distinct(tombstones.map((ticket) => ticket.state)),
    deletedShare: tombstones.length / tickets.length,
    stillReported: live.filter((ticket) => ticket.state === "reported"),
    movedOn: live.filter((ticket) => ticket.state !== "reported"),
    tombstones,
  };
};

const describeMembers = ({ nodes, members }: History) => {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const countByNodeAndRole = new Map<string, number>();
  for (const { nodeId, role } of members) {
    const key = `${nodeId} ${role}`;
    countByNodeAndRole.set(key, (countByNodeAndRole.get(key) ?? 0) + 1);
  }
  const countOn = (node: Node, role: Role): number =>
    countByNodeAndRole.get(`${node.id} ${role}`) ?? 0;
  const levelsOf = (role: Role): ReadonlyArray<string> =>
    distinct(
      members.filter((member) => member.role === role)
        .map((member) => nodesById.get(member.nodeId)?.level ?? "unknown"),
    );

  return {
    teamLeadsPerZone: distinct(
      nodes.filter((node) => node.level === "zone")
        .map((zone) => String(countOn(zone, "team_lead"))),
    ),
    operatorsPerLine: distinct(
      nodes.filter((node) => node.level === "line")
        .map((line) => String(countOn(line, "operator"))),
    ),
    levelsByRole: {
      operator: levelsOf("operator"),
      team_lead: levelsOf("team_lead"),
    },
    withoutName: members.filter((member) => member.name.trim() === ""),
  };
};

const describeOwnership = (
  { nodes, tickets, members }: History,
) => {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const membersById = new Map(members.map((member) => [member.id, member]));
  const isInBranchOf = (nodeId: number, memberNodeId: number): boolean => {
    const memberPath = nodesById.get(memberNodeId)?.path ?? "none";
    const ticketPath = nodesById.get(nodeId)?.path ?? "";
    return ticketPath.startsWith(memberPath) ||
      memberPath.startsWith(ticketPath);
  };
  return {
    statesWithoutOwner: distinct(
      tickets.filter(({ ownerId }) => ownerId === null).map(({ state }) =>
        state
      ),
    ),
    ownersNotTeamLeadsOfTheirBranch: tickets.filter(
      ({ nodeId, ownerId }) => {
        if (ownerId === null) return false;
        const owner = membersById.get(ownerId);
        return owner?.role !== "team_lead" ||
          !isInBranchOf(nodeId, owner.nodeId);
      },
    ),
  };
};

const describeHuddles = ({ nodes, members, huddles }: History) => {
  const zoneIds = nodes.filter(({ level }) => level === "zone").map(({ id }) =>
    id
  );
  const teamLeadByZone = new Map(
    members.filter(({ role }) => role === "team_lead").map((
      { id, nodeId },
    ) => [nodeId, id]),
  );
  const zonesWithHuddle = new Set(huddles.map(({ nodeId }) => nodeId));
  return {
    zonesWithoutHuddle: zoneIds.filter((id) => !zonesWithHuddle.has(id))
      .length,
    huddlesPerZone: huddles.length / zoneIds.length,
    endedAt: distinct(huddles.map(({ endedAt }) => endedAt)),
    notRunByTheirTeamLead: huddles.filter(({ nodeId, ranById }) =>
      teamLeadByZone.get(nodeId) !== ranById
    ),
    reachedAfterTheirEnd: huddles.filter(({ endedAt, cursorUpdatedAt }) =>
      Temporal.Instant.compare(cursorUpdatedAt, endedAt) > 0
    ),
  };
};

const fingerprint = async (value: unknown): Promise<string> =>
  encodeHex(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(value)),
    ),
  );

export const createSystemUnderTest = () => ({
  generateHistory,
  generateSiteHierarchy: (seed: number) =>
    describeSiteHierarchy(generateHistory(seed).nodes),
  generateTickets: (seed: number) => describeTickets(generateHistory(seed)),
  generateMembers: (seed: number) => describeMembers(generateHistory(seed)),
  generateOwnership: (seed: number) => describeOwnership(generateHistory(seed)),
  generateHuddles: (seed: number) => describeHuddles(generateHistory(seed)),
  huddlesOfHistoryPlacedOn: (seed: number, today: string) =>
    describeHuddles(
      placeHistoryOn(generateHistory(seed), Temporal.PlainDate.from(today)),
    ),
  fingerprintSiteHierarchyAndTickets: (seed: number): Promise<string> => {
    const { nodes, tickets } = generateMilestone1History(seed);
    // Milestone 1 had no owners: they are drawn after its tickets.
    return fingerprint({
      nodes,
      tickets: tickets.map(({ ownerId: _, ...milestone1 }) => milestone1),
    });
  },
});
