import { assert, assertExists } from "@std/assert";
import { decodeBase64Url, encodeBase64Url } from "@std/encoding";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { issueApiKey } from "../src/api-keys.ts";
import { createApp } from "../src/app.ts";
import { issueDemoSession } from "../src/demo-sessions.ts";
import { member } from "../src/schema.ts";
import {
  createSiteHierarchy,
  type EnrolledMember,
  enrolMember,
  nodeIdOf,
  type NodeName,
  nodeNameOf,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";
import { TEST_SETTINGS } from "./settings.ts";

const OpenedSession = z.object({ token: z.string(), expires_at: z.string() });
const Page = z.object({ data: z.array(z.object({ node_id: z.number() })) });
const MembersToPick = z.object({
  data: z.array(z.object({
    id: z.number(),
    role: z.string(),
    branch: z.object({ name: z.string() }),
  })),
});
const SignedContent = z.tuple([z.number()]).rest(z.unknown());

const UNKNOWN_MEMBER_ID = 999;

export const MALFORMED_REQUESTS = [
  "without a member",
  "whose member is not an id",
] as const;

const MALFORMED_REQUEST_BODIES = {
  "without a member": {},
  "whose member is not an id": { member_id: "first" },
} as const satisfies Record<(typeof MALFORMED_REQUESTS)[number], unknown>;

type Answer = Readonly<{
  status: number;
  wwwAuthenticate?: string;
  body: unknown;
}>;

const readAnswer = async (response: Response): Promise<Answer> => ({
  status: response.status,
  wwwAuthenticate: response.headers.get("WWW-Authenticate") ?? undefined,
  body: await response.json(),
});

const signMemberIdInstead = (
  token: string,
  { id }: EnrolledMember,
): string => {
  const [content, signature] = token.split(".");
  const [, ...rest] = SignedContent.parse(
    JSON.parse(new TextDecoder().decode(decodeBase64Url(content))),
  );
  return `${encodeBase64Url(JSON.stringify([id, ...rest]))}.${signature}`;
};

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  const { reportTicketOnEveryNode } = await createSiteHierarchy(database);
  const app = createApp(database, TEST_SETTINGS);

  const askWhoTheyAre = async (headers: HeadersInit) =>
    readAnswer(await app.request("/v2/me", { headers }));

  const actAs = (authorization: string) => ({
    readMe: () => askWhoTheyAre({ Authorization: authorization }),
    readTicketOn: async (name: NodeName) =>
      readAnswer(
        await app.request(`/v2/tickets/${nodeIdOf(name)}`, {
          headers: { Authorization: authorization },
        }),
      ),
    listTickets: async () => {
      const response = await app.request("/v2/tickets", {
        headers: { Authorization: authorization },
      });
      const { data } = Page.parse(await response.json());
      return {
        status: response.status,
        nodes: data.map(({ node_id }) => nodeNameOf(node_id)).toSorted(),
      };
    },
  });

  const requestDemoSession = async (body: unknown) =>
    readAnswer(
      await app.request("/v2/demo-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  const openDemoSession = async ({ id }: EnrolledMember) => {
    const requestedAt = Temporal.Now.instant();
    const answer = await requestDemoSession({ member_id: id });
    assert(answer.status === 201, JSON.stringify(answer));
    const { token, expires_at } = OpenedSession.parse(answer.body);
    return {
      token,
      lasts: Temporal.Instant.from(expires_at).since(requestedAt),
    };
  };

  return {
    reportTicketOnEveryNode,
    enrolOperatorOn: (node: NodeName) =>
      enrolMember(database, { role: "operator", node }),
    enrolTeamLeadOn: (node: NodeName) =>
      enrolMember(database, { role: "team_lead", node }),
    removeMember: async ({ id }: EnrolledMember): Promise<void> => {
      await database.delete(member).where(eq(member.id, id));
    },
    openDemoSession,
    openDemoSessionForUnknownMember: () =>
      requestDemoSession({ member_id: UNKNOWN_MEMBER_ID }),
    sendMalformedDemoSessionRequest: (
      kind: (typeof MALFORMED_REQUESTS)[number],
    ) => requestDemoSession(MALFORMED_REQUEST_BODIES[kind]),
    askWhoTheyAreWithoutCredential: () => askWhoTheyAre({}),
    listMembersToPick: async () => {
      const response = await app.request("/v2/members");
      const { data } = MembersToPick.parse(await response.json());
      return {
        status: response.status,
        members: data.map(({ id, role, branch }) => ({
          id,
          role,
          branch: branch.name,
        })),
      };
    },
    pickMember: async (picked: EnrolledMember) =>
      actAs(`Member ${(await openDemoSession(picked)).token}`),
    pickMemberAgo: async (
      { id }: EnrolledMember,
      ago: Temporal.Duration,
    ) => {
      const issued = await issueDemoSession(database, {
        memberId: id,
        now: Temporal.Now.instant().subtract(ago),
      });
      assert(issued.outcome === "issued");
      return actAs(`Member ${issued.token}`);
    },
    pickMemberThenChangeItTo: async (
      picked: EnrolledMember,
      other: EnrolledMember,
    ) => {
      const { token } = await openDemoSession(picked);
      return actAs(`Member ${signMemberIdInstead(token, other)}`);
    },
    connectClient: async ({ scope }: Readonly<{ scope: NodeName }>) => {
      const issued = await issueApiKey(database, {
        integrationClient: "BI",
        permissions: ["tickets:read"],
        scopeNodeId: nodeIdOf(scope),
      });
      assertExists(issued);
      return actAs(`Bearer ${issued.key}`);
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
