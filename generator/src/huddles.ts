import { LAST_HUDDLE_END } from "./demonstration-zone.ts";
import type { Member } from "./members.ts";
import type { Node } from "./site-hierarchy.ts";
import { isoTime, type Ticket } from "./tickets.ts";

/** A huddle that ended, and the position of v2's sync it had read up to (ADR 0005). */
export type Huddle = Readonly<{
  id: number;
  nodeId: number;
  ranById: number;
  endedAt: string;
  cursorUpdatedAt: string;
  cursorTicketId: number;
}>;

type Position = Readonly<{ updatedAt: number; id: number }>;

const isLater = (one: Position, other: Position): boolean =>
  one.updatedAt > other.updatedAt ||
  (one.updatedAt === other.updatedAt && one.id > other.id);

const zoneByNode = (nodes: ReadonlyArray<Node>): ReadonlyMap<number, number> =>
  new Map(
    nodes.flatMap((node): Array<[number, number]> => {
      if (node.level === "zone") return [[node.id, node.id]];
      if (node.level === "line" && node.parentId !== null) {
        return [[node.id, node.parentId]];
      }
      return [];
    }),
  );

const lastChangeByZone = (
  { nodes, tickets }: Readonly<
    { nodes: ReadonlyArray<Node>; tickets: ReadonlyArray<Ticket> }
  >,
): ReadonlyMap<number, Position> => {
  const zones = zoneByNode(nodes);
  const readByTheHuddle = tickets
    .map(({ id, nodeId, updatedAt }) => ({
      zoneId: zones.get(nodeId),
      change: {
        updatedAt: Temporal.Instant.from(updatedAt).epochMilliseconds,
        id,
      },
    }))
    .filter(({ change }) => change.updatedAt <= LAST_HUDDLE_END);
  const lastChanges = new Map<number, Position>();
  for (const { zoneId, change } of readByTheHuddle) {
    if (zoneId === undefined) continue;
    const last = lastChanges.get(zoneId);
    if (last === undefined || isLater(change, last)) {
      lastChanges.set(zoneId, change);
    }
  }
  return lastChanges;
};

/** Every zone's last huddle, run by its team lead the day before the history's today. */
export const generateHuddles = (
  { nodes, tickets, members }: Readonly<{
    nodes: ReadonlyArray<Node>;
    tickets: ReadonlyArray<Ticket>;
    members: ReadonlyArray<Member>;
  }>,
): ReadonlyArray<Huddle> => {
  const lastChanges = lastChangeByZone({ nodes, tickets });
  const nothingRead: Position = { updatedAt: LAST_HUDDLE_END, id: 0 };
  return members
    .filter(({ role }) => role === "team_lead")
    .map(({ id, nodeId }, index) => {
      const reached = lastChanges.get(nodeId) ?? nothingRead;
      return {
        id: index + 1,
        nodeId,
        ranById: id,
        endedAt: isoTime(LAST_HUDDLE_END),
        cursorUpdatedAt: isoTime(reached.updatedAt),
        cursorTicketId: reached.id,
      };
    });
};
