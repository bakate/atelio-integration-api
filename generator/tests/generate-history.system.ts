import {
  generateHistory,
  type History,
  type Level,
  type Node,
} from "../src/generate-history.ts";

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

export const createSystemUnderTest = () => ({
  generateHistory,
  generateSiteHierarchy: (seed: number) =>
    describeSiteHierarchy(generateHistory(seed).nodes),
  generateTickets: (seed: number) => describeTickets(generateHistory(seed)),
});
