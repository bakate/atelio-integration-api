import { encodeHex } from "@std/encoding";
import { and, asc, eq, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "./database.ts";
import { CATEGORIES, node, reportIdempotencyKey, ticket } from "./schema.ts";
import { isNodeInScope, type Permission, type Scope } from "./scope.ts";
import {
  presentChange,
  presentTicket,
  type Ticket,
  type Tombstone,
} from "./tickets.ts";

export const TICKETS_REPORT: Permission = "tickets:report";

export const TITLE_MAXIMUM_LENGTH = 120;
export const DESCRIPTION_MAXIMUM_LENGTH = 1000;

export const IDEMPOTENCY_KEYS_KEPT_FOR = Temporal.Duration.from({ hours: 24 });

const TicketReport = z.object({
  node_id: z.int().positive(),
  category: z.enum(CATEGORIES),
  title: z.string().trim().min(1).max(TITLE_MAXIMUM_LENGTH),
  description: z.string().trim().max(DESCRIPTION_MAXIMUM_LENGTH).default(""),
});

type TicketReport = Readonly<z.infer<typeof TicketReport>>;

export const REPORT_ERRORS = {
  report:
    "Send the report as a JSON object: `node_id`, `category`, `title`, and an optional `description`.",
  node_id: "Send `node_id`, the id of the node the deviation concerns.",
  category: `Send \`category\`, one of ${CATEGORIES.join(", ")}.`,
  title: `Send a \`title\` of 1 to ${TITLE_MAXIMUM_LENGTH} characters.`,
  description:
    `A \`description\` is at most ${DESCRIPTION_MAXIMUM_LENGTH} characters.`,
} as const satisfies Record<keyof TicketReport | "report", string>;

type ReportPart = keyof typeof REPORT_ERRORS;

const isReportPart = (key: PropertyKey | undefined): key is ReportPart =>
  typeof key === "string" && Object.hasOwn(REPORT_ERRORS, key);

type ReportReading = Readonly<
  | { outcome: "read"; report: TicketReport }
  | { outcome: "invalid"; detail: string }
>;

const readReport = (body: unknown): ReportReading => {
  const parsed = TicketReport.safeParse(body);
  if (parsed.success) return { outcome: "read", report: parsed.data };
  const wrongParts = new Set(
    parsed.error.issues.map(({ path: [part] }) =>
      isReportPart(part) ? part : "report"
    ),
  );
  return {
    outcome: "invalid",
    detail: [...wrongParts].map((part) => REPORT_ERRORS[part]).join(" "),
  };
};

const IdempotencyKey = z.uuid();

const hashReport = async (
  { node_id, category, title, description }: TicketReport,
): Promise<string> =>
  encodeHex(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(
        JSON.stringify([node_id, category, title, description]),
      ),
    ),
  );

type ReportOutcomes = {
  "reported": Readonly<{ ticket: Ticket }>;
  "already reported": Readonly<{ ticket: Ticket | Tombstone }>;
  "another report under this key": Readonly<Record<never, never>>;
  "unknown node": Readonly<Record<never, never>>;
  "missing idempotency key": Readonly<Record<never, never>>;
  "invalid report": Readonly<{ detail: string }>;
};

export type ReportOutcomeName = keyof ReportOutcomes;

export type ReportOutcomeOf<Name extends ReportOutcomeName> =
  & Readonly<{ outcome: Name }>
  & ReportOutcomes[Name];

export type ReportOutcome = {
  [Name in ReportOutcomeName]: ReportOutcomeOf<Name>;
}[ReportOutcomeName];

type ReportRequest = Readonly<{
  scope: Scope;
  idempotencyKey: string | undefined;
  body: unknown;
  now: Temporal.Instant;
}>;

type ReadRequest = Readonly<{
  scope: Scope;
  key: string;
  report: TicketReport;
  now: Temporal.Instant;
}>;

export const reportTicket = (
  database: Database,
  { scope, idempotencyKey, body, now }: ReportRequest,
): Promise<ReportOutcome> => {
  const key = IdempotencyKey.safeParse(idempotencyKey);
  if (!key.success) {
    return Promise.resolve({ outcome: "missing idempotency key" });
  }
  const reading = readReport(body);
  if (reading.outcome === "invalid") {
    return Promise.resolve({
      outcome: "invalid report",
      detail: reading.detail,
    });
  }
  return recordOnce(database, {
    scope,
    key: key.data,
    report: reading.report,
    now,
  });
};

const recordOnce = (
  database: Database,
  { scope, key, report, now }: ReadRequest,
): Promise<ReportOutcome> =>
  database.transaction(async (transaction): Promise<ReportOutcome> => {
    const [inScope] = await transaction.select({ id: node.id }).from(node)
      .where(and(eq(node.id, report.node_id), isNodeInScope(scope)));
    if (!inScope) return { outcome: "unknown node" };

    await transaction.delete(reportIdempotencyKey).where(
      lt(
        reportIdempotencyKey.receivedAt,
        now.subtract(IDEMPOTENCY_KEYS_KEPT_FOR).toString(),
      ),
    );
    const reportHash = await hashReport(report);
    // A report sent again at the same moment waits here for the first to commit, then claims
    // nothing. The ticket's id is taken first: Django checks foreign keys at the commit.
    const [claimed] = await transaction.insert(reportIdempotencyKey)
      .values({
        key,
        reportHash,
        ticketId: sql`nextval(pg_get_serial_sequence('ticket', 'id'))`,
      })
      .onConflictDoNothing()
      .returning({ ticketId: reportIdempotencyKey.ticketId });

    if (claimed) {
      const [reported] = await transaction.insert(ticket).values({
        id: claimed.ticketId,
        nodeId: report.node_id,
        category: report.category,
        title: report.title,
        description: report.description,
        state: "reported",
      }).returning();
      return { outcome: "reported", ticket: presentTicket(reported) };
    }

    const [earlier] = await transaction
      .select({ reportHash: reportIdempotencyKey.reportHash, ticket })
      .from(reportIdempotencyKey)
      .innerJoin(ticket, eq(ticket.id, reportIdempotencyKey.ticketId))
      .where(eq(reportIdempotencyKey.key, key));
    return earlier.reportHash === reportHash
      ? { outcome: "already reported", ticket: presentChange(earlier.ticket) }
      : { outcome: "another report under this key" };
  });

export type Line = Readonly<{ node_id: number; name: string }>;

export const listLinesToReportOn = (
  database: Database,
  scope: Scope,
): Promise<ReadonlyArray<Line>> =>
  database.select({ node_id: node.id, name: node.name }).from(node)
    .where(and(eq(node.level, "line"), isNodeInScope(scope)))
    .orderBy(asc(node.path));
