import type { Context } from "hono";
import { createFactory } from "hono/factory";
import { z } from "zod";
import { DEMO_SESSION_EXPECTED } from "./authentication.ts";
import { requireCredential, requirePermission } from "./guards.ts";
import {
  jsonContent,
  type Operation,
  problemExample,
  readJson,
} from "./operation.ts";
import {
  answerProblem,
  type Problem,
  PROBLEM_CONTENT_TYPE,
  v2Problems,
} from "./problem.ts";
import type { Permission } from "./scope.ts";
import {
  carryOutCommand,
  type CommandOutcomeName,
  type CommandOutcomeOf,
  type TicketCommand,
  VERIFICATION_OUTCOMES,
} from "./ticket-commands.ts";
import { TICKET_EXAMPLE, TOMBSTONE_EXAMPLE } from "./ticket-operations.ts";
import { versionTag } from "./ticket-version.ts";
import { TicketId } from "./tickets.ts";
import { traceDatabase, traceTakenOn } from "./tracing.ts";

const factory = createFactory();

export const COMMAND_PERMISSIONS = {
  "take on": "tickets:take-on",
  "resolve": "tickets:resolve",
  "verify, verified": "tickets:verify",
  "verify, refuted": "tickets:verify",
} as const satisfies Record<TicketCommand, Permission>;

type Answer<Name extends CommandOutcomeName> = (
  context: Context,
  outcome: CommandOutcomeOf<Name>,
) => Response;

const ANSWERS: { [Name in CommandOutcomeName]: Answer<Name> } = {
  "applied": (context, { ticket }) => {
    context.header("ETag", versionTag(ticket));
    return context.json(ticket);
  },
  "not allowed": (context, { state, command }) =>
    answerProblem(context, v2Problems.commandNotAllowed(state, command)),
  "changed since": (context, { ticket }) => {
    context.header("ETag", versionTag(ticket));
    return answerProblem(context, v2Problems.ticketChanged(ticket));
  },
  "deleted": (context, { tombstone }) => {
    context.header("ETag", versionTag(tombstone));
    return context.json(tombstone, 410);
  },
  "not found": (context) => answerProblem(context, v2Problems.unknownTicket),
};

const answerOutcome = <Name extends CommandOutcomeName>(
  context: Context,
  outcome: CommandOutcomeOf<Name>,
): Response => ANSWERS[outcome.outcome](context, outcome);

const EffectivenessVerification = z.object({
  outcome: z.enum(VERIFICATION_OUTCOMES),
});

const VERIFICATION_COMMANDS = {
  verified: "verify, verified",
  refuted: "verify, refuted",
} as const satisfies Record<
  (typeof VERIFICATION_OUTCOMES)[number],
  TicketCommand
>;

type ReadCommand = (context: Context) => Promise<
  Readonly<
    | { outcome: "read"; command: TicketCommand }
    | { outcome: "refused"; problem: Problem }
  >
>;

type CommandRoute = Readonly<{
  operationId: string;
  action: string;
  permission: Permission;
  summary: string;
  description: string;
  readCommand: ReadCommand;
  body?: Readonly<{ requestBody: unknown; refusal: Problem }>;
}>;

const always = (command: TicketCommand): ReadCommand => () =>
  Promise.resolve({ outcome: "read", command });

const describeCommand = (
  { operationId, permission, summary, description, body }: CommandRoute,
) => ({
  operationId,
  summary,
  description:
    `${description} The ticket must still be in the version of \`If-Match\`, and its state must allow the command.`,
  security: [{ demoSession: [permission] }],
  parameters: [
    {
      name: "id",
      in: "path",
      required: true,
      schema: { type: "integer", minimum: 1 },
      example: TICKET_EXAMPLE.id,
    },
    {
      name: "If-Match",
      in: "header",
      required: true,
      description:
        "The `ETag` of the version you read: the command is carried out only if the ticket is still in it.",
      schema: { type: "string" },
      example: versionTag(TICKET_EXAMPLE),
    },
  ],
  ...(body && { requestBody: body.requestBody }),
  responses: {
    "200": {
      description: "The ticket, in its new version",
      headers: { ETag: { $ref: "#/components/headers/ETag" } },
      content: jsonContent("Ticket", TICKET_EXAMPLE),
    },
    ...(body && { "400": problemExample(body.refusal) }),
    "401": problemExample(v2Problems.invalidDemoSession("missing")),
    "403": problemExample(
      v2Problems.missingPermission(permission, "demo session"),
    ),
    "404": problemExample(v2Problems.unknownTicket),
    "409": problemExample(v2Problems.commandNotAllowed("closed", "take on")),
    "410": {
      description: "The ticket was deleted: its tombstone",
      headers: { ETag: { $ref: "#/components/headers/ETag" } },
      content: jsonContent("Tombstone", TOMBSTONE_EXAMPLE),
    },
    "412": {
      description: v2Problems.ticketChanged(TICKET_EXAMPLE).title,
      headers: { ETag: { $ref: "#/components/headers/ETag" } },
      content: {
        [PROBLEM_CONTENT_TYPE]: {
          schema: { $ref: "#/components/schemas/TicketChanged" },
          example: v2Problems.ticketChanged(TICKET_EXAMPLE),
        },
      },
    },
    "428": problemExample(v2Problems.versionRequired),
  },
});

const commandOperation = (route: CommandRoute): Operation => ({
  method: "POST",
  path: `/v2/tickets/:id/${route.action}`,
  described: describeCommand(route),
  serve: (database) =>
    factory.createHandlers(
      requireCredential(database, DEMO_SESSION_EXPECTED),
      requirePermission(route.permission),
      async (context) => {
        const { authenticated, scope } = context.var;
        if (authenticated.credential !== "demo session") {
          return answerProblem(context, v2Problems.notAMember);
        }
        const ifMatch = context.req.header("If-Match");
        if (ifMatch === undefined) {
          return answerProblem(context, v2Problems.versionRequired);
        }
        const read = await route.readCommand(context);
        if (read.outcome === "refused") {
          return answerProblem(context, read.problem);
        }
        const id = TicketId.safeParse(context.req.param("id"));
        if (!id.success) {
          return answerProblem(context, v2Problems.unknownTicket);
        }
        const outcome = await traceDatabase(read.command, () =>
          carryOutCommand(database, {
            scope,
            member: authenticated.member,
            id: id.data,
            ifMatch,
            command: read.command,
          }));
        if (outcome.outcome === "applied" && read.command === "take on") {
          traceTakenOn(outcome.ticket);
        }
        return answerOutcome(context, outcome);
      },
    ),
});

export const TICKET_COMMAND_OPERATIONS: ReadonlyArray<Operation> = [
  commandOperation({
    operationId: "takeOnTicket",
    action: "take-on",
    permission: COMMAND_PERMISSIONS["take on"],
    summary: "Take a ticket on",
    description:
      "The member accepts responsibility for a reported ticket: it becomes taken on, and they its owner.",
    readCommand: always("take on"),
  }),
  commandOperation({
    operationId: "resolveTicket",
    action: "resolve",
    permission: COMMAND_PERMISSIONS["resolve"],
    summary: "Resolve a ticket",
    description:
      "The owner considers the deviation of a ticket taken on treated: it becomes resolved, until its effectiveness verification.",
    readCommand: always("resolve"),
  }),
  commandOperation({
    operationId: "recordEffectivenessVerification",
    action: "effectiveness-verification",
    permission: COMMAND_PERMISSIONS["verify, verified"],
    summary: "Record a ticket's effectiveness verification",
    description:
      "Records whether the deviation of a resolved ticket has come back: `verified` closes the ticket, `refuted` returns it to taken on.",
    body: {
      requestBody: {
        required: true,
        content: jsonContent("EffectivenessVerification", {
          outcome: "verified",
        }),
      },
      refusal: v2Problems.invalidEffectivenessVerification,
    },
    readCommand: async (context) => {
      const verification = EffectivenessVerification.safeParse(
        await readJson(context),
      );
      return verification.success
        ? {
          outcome: "read",
          command: VERIFICATION_COMMANDS[verification.data.outcome],
        }
        : {
          outcome: "refused",
          problem: v2Problems.invalidEffectivenessVerification,
        };
    },
  }),
];
