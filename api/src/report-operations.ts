import type { Context } from "hono";
import { createFactory } from "hono/factory";
import { DEMO_SESSION_EXPECTED } from "./authentication.ts";
import { requireCredential, requirePermission } from "./guards.ts";
import {
  jsonContent,
  type Operation,
  problemExample,
  readJson,
} from "./operation.ts";
import { answerProblem, v2Problems } from "./problem.ts";
import {
  DESCRIPTION_MAXIMUM_LENGTH,
  IDEMPOTENCY_KEYS_KEPT_FOR,
  type Line,
  listLinesToReportOn,
  REPORT_ERRORS,
  type ReportOutcomeName,
  type ReportOutcomeOf,
  reportTicket,
  TICKETS_REPORT,
  TITLE_MAXIMUM_LENGTH,
} from "./reports.ts";
import { CATEGORIES } from "./schema.ts";
import type { Ticket } from "./tickets.ts";
import { traceDatabase } from "./tracing.ts";

const factory = createFactory();

const REPORTED_EXAMPLE: Ticket = {
  id: 1043,
  node_id: 58,
  category: "safety",
  title: "Guard rail missing",
  description: "Beside the palletiser, since the night shift.",
  state: "reported",
  owner_id: null,
  reported_at: "2026-12-23T07:42:00.118Z",
  updated_at: "2026-12-23T07:42:00.118Z",
};

const LINE_EXAMPLE: Line = { node_id: 58, name: "Line 1" };

const REQUIRES_TICKETS_REPORT = [{ demoSession: [TICKETS_REPORT] }];

const AUTHORIZATION_PROBLEMS = {
  "401": problemExample(v2Problems.invalidDemoSession("missing")),
  "403": problemExample(
    v2Problems.missingPermission(TICKETS_REPORT, "demo session"),
  ),
};

type Answer<Name extends ReportOutcomeName> = (
  context: Context,
  outcome: ReportOutcomeOf<Name>,
) => Response;

// The IETF's draft of the Idempotency-Key header: 400 without it, 422 when reused for another body.
const REPORT_ANSWERS: { [Name in ReportOutcomeName]: Answer<Name> } = {
  "reported": (context, { ticket }) => context.json(ticket, 201),
  "already reported": (context, { ticket }) =>
    context.json(ticket, "deleted_at" in ticket ? 410 : 200),
  "another report under this key": (context) =>
    answerProblem(context, v2Problems.idempotencyKeyReused),
  "unknown node": (context) => answerProblem(context, v2Problems.unknownNode),
  "missing idempotency key": (context) =>
    answerProblem(context, v2Problems.missingIdempotencyKey),
  "invalid report": (context, { detail }) =>
    answerProblem(context, v2Problems.invalidReport(detail)),
};

const answerReport = <Name extends ReportOutcomeName>(
  context: Context,
  outcome: ReportOutcomeOf<Name>,
): Response => REPORT_ANSWERS[outcome.outcome](context, outcome);

const reportTicketOperation: Operation = {
  method: "POST",
  path: "/v2/tickets",
  described: {
    operationId: "reportTicket",
    summary: "Report a deviation",
    description:
      `Records a ticket in the reported state, on a node of the member's branch. Send it with an \`Idempotency-Key\`, a UUID created with the draft of the report: sent again with the same key, as after a double tap or a lost answer, the report answers 200 with the ticket of the first, and creates no second one. A key is kept ${IDEMPOTENCY_KEYS_KEPT_FOR.hours} hours.`,
    security: REQUIRES_TICKETS_REPORT,
    parameters: [{
      name: "Idempotency-Key",
      in: "header",
      required: true,
      description:
        "A UUID created with the draft of the report, sent again unchanged with every retry of that report.",
      schema: { type: "string", format: "uuid" },
      example: "5f0c7a52-9b1e-4f4e-9a57-3c2d8e0b6a11",
    }],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["node_id", "category", "title"],
            properties: {
              node_id: {
                type: "integer",
                description:
                  "The node of the member's branch the deviation concerns, usually their line.",
              },
              category: { type: "string", enum: CATEGORIES },
              title: {
                type: "string",
                minLength: 1,
                maxLength: TITLE_MAXIMUM_LENGTH,
              },
              description: {
                type: "string",
                maxLength: DESCRIPTION_MAXIMUM_LENGTH,
              },
            },
          },
          example: {
            node_id: REPORTED_EXAMPLE.node_id,
            category: REPORTED_EXAMPLE.category,
            title: REPORTED_EXAMPLE.title,
            description: REPORTED_EXAMPLE.description,
          },
        },
      },
    },
    responses: {
      "200": {
        description:
          "Already reported with this key: the ticket of the first report",
        content: jsonContent("Ticket", REPORTED_EXAMPLE),
      },
      "201": {
        description: "The ticket reported",
        content: jsonContent("Ticket", REPORTED_EXAMPLE),
      },
      "400": problemExample(v2Problems.missingIdempotencyKey),
      ...AUTHORIZATION_PROBLEMS,
      "404": problemExample(v2Problems.unknownNode),
      "410": {
        description:
          "Already reported with this key, and its ticket deleted since: its tombstone",
        content: jsonContent("Tombstone", {
          id: REPORTED_EXAMPLE.id,
          deleted_at: "2026-12-23T09:12:44.031Z",
        }),
      },
      "422": problemExample(v2Problems.invalidReport(REPORT_ERRORS.title)),
    },
  },
  serve: (database) =>
    factory.createHandlers(
      requireCredential(database, DEMO_SESSION_EXPECTED),
      requirePermission(TICKETS_REPORT),
      async (context) => {
        const body = await readJson(context);
        return answerReport(
          context,
          await traceDatabase("report", () =>
            reportTicket(database, {
              scope: context.var.scope,
              idempotencyKey: context.req.header("Idempotency-Key"),
              body,
              now: Temporal.Now.instant(),
            })),
        );
      },
    ),
};

const listLinesToReportOnOperation: Operation = {
  method: "GET",
  path: "/v2/lines",
  described: {
    operationId: "listLinesToReportOn",
    summary: "List the lines to report on",
    description:
      "Returns the lines of the member's branch, a deviation can be reported on: an operator's own line, or every line of a team lead's zone.",
    security: REQUIRES_TICKETS_REPORT,
    responses: {
      "200": {
        description: "The lines of the member's branch",
        content: jsonContent("Lines", { data: [LINE_EXAMPLE] }),
      },
      ...AUTHORIZATION_PROBLEMS,
    },
  },
  serve: (database) =>
    factory.createHandlers(
      requireCredential(database, DEMO_SESSION_EXPECTED),
      requirePermission(TICKETS_REPORT),
      async (context) =>
        context.json({
          data: await listLinesToReportOn(database, context.var.scope),
        }),
    ),
};

export const REPORT_OPERATIONS = [
  reportTicketOperation,
  listLinesToReportOnOperation,
];
