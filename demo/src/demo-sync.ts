import { issueApiKey } from "@atelio/api/api-keys";
import type { Database } from "@atelio/api/database";
import { node, ticket } from "@atelio/api/schema";
import {
  generateMilestone1History,
  type History,
  type Node,
} from "@atelio/generator";
import { loadDemonstration, loadHistory } from "@atelio/generator/load-history";
import { eq, sql } from "drizzle-orm";
import { type SyncResult, syncThroughV1, syncThroughV2 } from "./syncs.ts";
import { type Tally, tallyAgainstTruth, type Truth } from "./tally.ts";
import { planWrites, type Round, startWriter, type Writer } from "./writer.ts";

export type DemoSettings = Readonly<{
  /** The single entry point, which serves v2 and forwards v1. */
  entryPoint: string;
  /** The v1 token of the generated organisation. */
  organisationToken: string;
  seed: number;
}>;

export type SyncReport = Tally & Readonly<{ pages: number; collected: number }>;

export type DemoReport = Readonly<{
  seed: number;
  division: string;
  changes: number;
  deletions: number;
  v1: SyncReport;
  v2: SyncReport;
}>;

const DIVISION_NAME = "Dairy";
// Small enough for each sync to read more pages than the writer has rounds.
const PAGE_SIZE = 100;

const findDivision = ({ nodes }: History): Node => {
  const division = nodes.find(({ level, name }) =>
    level === "division" && name === DIVISION_NAME
  );
  if (!division) throw new Error(`The history has no ${DIVISION_NAME}`);
  return division;
};

const readTruth = async (
  database: Database,
  division: Node,
): Promise<Truth> => {
  const rows = await database
    .select({ id: ticket.id, deletedAt: ticket.deletedAt })
    .from(ticket)
    .innerJoin(node, eq(node.id, ticket.nodeId))
    .where(sql`${node.path} ^@ ${division.path}`);
  return {
    ticketIds: new Set(
      rows.filter(({ deletedAt }) => deletedAt === null).map(({ id }) => id),
    ),
    tombstoneIds: new Set(
      rows.filter(({ deletedAt }) => deletedAt !== null).map(({ id }) => id),
    ),
  };
};

type DemoSync = Readonly<{
  database: Database;
  division: Node;
  rounds: ReadonlyArray<Round>;
  sync: (betweenPages: Writer["betweenPages"]) => Promise<SyncResult>;
}>;

/** Runs one sync under its own writer, then compares what it collected with the database. */
const syncUnderWriter = async (
  { database, division, rounds, sync }: DemoSync,
): Promise<SyncReport> => {
  const writer = startWriter(database, rounds);
  const { pages, collected } = await sync(writer.betweenPages);
  writer.checkEveryRoundWritten();
  return {
    pages,
    collected: collected.length,
    ...tallyAgainstTruth(collected, await readTruth(database, division)),
  };
};

/**
 * Syncs one division through v1, then through v2, each time from the same generated history and
 * with the same concurrent writer, and compares what each collected with the database.
 *
 * It replaces every node, ticket and API key of the database, which must be the entry point's, and
 * leaves it holding the seeded history placed on today, as `deno task load` does, without the
 * writer's changes and without API keys, even when a sync fails.
 */
export const runDemoSync = async (
  database: Database,
  { entryPoint, organisationToken, seed }: DemoSettings,
): Promise<DemoReport> => {
  const history = generateMilestone1History(seed);
  const division = findDivision(history);
  const divisionNodeIds = new Set(
    history.nodes
      .filter(({ path }) => path.startsWith(division.path))
      .map(({ id }) => id),
  );
  const rounds = planWrites({ history, divisionNodeIds, seed });

  await loadHistory(database, history);
  try {
    const v1 = await syncUnderWriter({
      database,
      division,
      rounds,
      sync: (betweenPages) =>
        syncThroughV1({
          entryPoint,
          credential: organisationToken,
          limit: PAGE_SIZE,
          betweenPages,
          nodeIds: divisionNodeIds,
        }),
    });

    await loadHistory(database, history);
    const issued = await issueApiKey(database, {
      integrationClient: "demo-sync",
      permissions: ["tickets:read"],
      scopeNodeId: division.id,
    });
    if (!issued) throw new Error(`No node has the id ${division.id}`);
    const v2 = await syncUnderWriter({
      database,
      division,
      rounds,
      sync: (betweenPages) =>
        syncThroughV2({
          entryPoint,
          credential: issued.key,
          limit: PAGE_SIZE,
          betweenPages,
        }),
    });
    return {
      seed,
      division: division.name,
      changes: rounds.flatMap(({ changes }) => changes).length,
      deletions: rounds.flatMap(({ deletions }) => deletions).length,
      v1,
      v2,
    };
  } finally {
    await loadDemonstration(database, {
      seed,
      today: Temporal.Now.plainDateISO("UTC"),
    });
  }
};
