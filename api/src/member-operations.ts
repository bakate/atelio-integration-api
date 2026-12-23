import type { Context } from "hono";
import { createFactory } from "hono/factory";
import { DEMO_SESSION_EXPECTED } from "./authentication.ts";
import { DemoSessionRequest, issueDemoSession } from "./demo-sessions.ts";
import { requireCredential } from "./guards.ts";
import {
  describeMember,
  listMembersToPick,
  ROLE_PERMISSIONS,
} from "./members.ts";
import { jsonContent, type Operation, problemExample } from "./operation.ts";
import { answerProblem, v2Problems } from "./problem.ts";

const factory = createFactory();

const MEMBER_EXAMPLE = {
  id: 12,
  name: "Camille Martin",
  role: "team_lead",
  permissions: ROLE_PERMISSIONS.team_lead,
  branch: { node_id: 57, level: "zone", name: "Packaging" },
} as const;

const readJson = async (context: Context): Promise<unknown> => {
  try {
    return await context.req.json();
  } catch {
    return undefined;
  }
};

const listMembersToPickOperation: Operation = {
  method: "GET",
  path: "/v2/members",
  described: {
    operationId: "listMembersToPick",
    summary: "List the members of the demonstration",
    description:
      "Returns the members of the demonstration zone, the first zone of the site hierarchy: its team lead, then the operators of its lines. Pick one to open a demo session.",
    security: [],
    responses: {
      "200": {
        description: "The members to pick from",
        content: jsonContent("MembersToPick", { data: [MEMBER_EXAMPLE] }),
      },
    },
  },
  serve: (database) =>
    factory.createHandlers(async (context) =>
      context.json({
        data: (await listMembersToPick(database)).map(describeMember),
      })
    ),
};

const openDemoSessionOperation: Operation = {
  method: "POST",
  path: "/v2/demo-sessions",
  described: {
    operationId: "openDemoSession",
    summary: "Act as a member of the demonstration",
    description:
      "Returns a token that identifies the member until it expires. Anyone may open one for any member: it is a demonstration on synthetic data, not a sign-in.",
    security: [],
    requestBody: {
      required: true,
      content: jsonContent("DemoSessionRequest", { member_id: 12 }),
    },
    responses: {
      "201": {
        description: "The demo session",
        content: jsonContent("DemoSession", {
          token: "WzEyLCIyMDI2LTEyLTIzVDE4OjAwOjAwWiJd.Kq3x0d9V2lYb",
          expires_at: "2026-12-23T18:00:00Z",
        }),
      },
      "400": problemExample(v2Problems.invalidDemoSessionRequest),
      "404": problemExample(v2Problems.unknownMember),
    },
  },
  serve: (database) =>
    factory.createHandlers(async (context) => {
      const request = DemoSessionRequest.safeParse(await readJson(context));
      if (!request.success) {
        return answerProblem(context, v2Problems.invalidDemoSessionRequest);
      }
      const issued = await issueDemoSession(database, {
        memberId: request.data.member_id,
        now: Temporal.Now.instant(),
      });
      if (issued.outcome === "unknown member") {
        return answerProblem(context, v2Problems.unknownMember);
      }
      return context.json({
        token: issued.token,
        expires_at: issued.expiresAt.toString(),
      }, 201);
    }),
};

const readMeOperation: Operation = {
  method: "GET",
  path: "/v2/me",
  described: {
    operationId: "readMe",
    summary: "Read the member of the demo session",
    description:
      "Returns the member, their role, the permissions it gives them, and their branch.",
    security: [{ demoSession: [] }],
    responses: {
      "200": {
        description: "The member",
        content: jsonContent("Member", MEMBER_EXAMPLE),
      },
      "401": problemExample(v2Problems.invalidDemoSession("expired")),
      "403": problemExample(v2Problems.notAMember),
    },
  },
  serve: (database) =>
    factory.createHandlers(
      requireCredential(database, DEMO_SESSION_EXPECTED),
      (context) => {
        const { authenticated } = context.var;
        return authenticated.credential === "demo session"
          ? context.json(describeMember(authenticated.member))
          : answerProblem(context, v2Problems.notAMember);
      },
    ),
};

export const MEMBER_OPERATIONS = [
  listMembersToPickOperation,
  openDemoSessionOperation,
  readMeOperation,
];
