import { assertEquals } from "@std/assert";
import { DEMO_SESSION_DURATION } from "../src/demo-sessions.ts";
import { v2Problems } from "../src/problem.ts";
import {
  createSystemUnderTest,
  MALFORMED_REQUESTS,
} from "./demo-sessions.system.ts";
import { MEMBER_NAME, nodeIdOf } from "./site-hierarchy.ts";

const LINE = "Dairy > Site A > Packaging > Line 1";
const ZONE = "Dairy > Site A > Packaging";
const OTHER_LINE = "Dairy > Site A > Packaging > Line 2";

Deno.test("Given members on the demonstration zone, on its line and on another site, when a visitor lists the members to pick from, then they are the zone's, its team lead first", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.enrolOperatorOn(LINE);
  const teamLead = await system.enrolTeamLeadOn(ZONE);
  await system.enrolOperatorOn("Site D");

  const { status, members } = await system.listMembersToPick();

  assertEquals(status, 200);
  assertEquals(members, [
    { id: teamLead.id, role: "team_lead", branch: ZONE },
    { id: operator.id, role: "operator", branch: LINE },
  ]);
});

Deno.test("Given a member, when a visitor opens a demo session for them, then it lasts 8 hours", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.enrolOperatorOn(LINE);

  const { lasts } = await system.openDemoSession(operator);

  assertEquals(Math.round(lasts.total("hours")), 8);
});

Deno.test("Given the demo session of an operator, when they ask who they are, then they are an operator who reads and reports the tickets of their line", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.enrolOperatorOn(LINE);
  const session = await system.pickMember(operator);

  const { status, body } = await session.readMe();

  assertEquals(status, 200);
  assertEquals(body, {
    id: operator.id,
    name: MEMBER_NAME,
    role: "operator",
    permissions: ["tickets:read", "tickets:report"],
    branch: { node_id: nodeIdOf(LINE), level: "line", name: LINE },
  });
});

Deno.test("Given the demo session of a team lead, when they ask who they are, then they also take on, resolve, verify and run the huddles of their zone", async () => {
  await using system = await createSystemUnderTest();
  const teamLead = await system.enrolTeamLeadOn(ZONE);
  const session = await system.pickMember(teamLead);

  const { body } = await session.readMe();

  assertEquals(body, {
    id: teamLead.id,
    name: MEMBER_NAME,
    role: "team_lead",
    permissions: [
      "tickets:read",
      "tickets:report",
      "tickets:take-on",
      "tickets:resolve",
      "tickets:verify",
      "huddles:run",
    ],
    branch: { node_id: nodeIdOf(ZONE), level: "zone", name: ZONE },
  });
});

Deno.test("Given a ticket on every node, when an operator lists tickets, then they see only those of their line", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOnEveryNode();
  const operator = await system.enrolOperatorOn(LINE);
  const session = await system.pickMember(operator);

  const { status, nodes } = await session.listTickets();

  assertEquals(status, 200);
  assertEquals(nodes, [LINE]);
});

Deno.test("Given a ticket on every node, when a team lead lists tickets, then they see those of their zone and its lines only", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOnEveryNode();
  const teamLead = await system.enrolTeamLeadOn(ZONE);
  const session = await system.pickMember(teamLead);

  const { nodes } = await session.listTickets();

  assertEquals(nodes, [ZONE, LINE, OTHER_LINE]);
});

Deno.test("Given a ticket on every node, when an operator reads tickets by id, then they read the ticket of their line, and the zone's is unknown to them", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOnEveryNode();
  const operator = await system.enrolOperatorOn(LINE);
  const session = await system.pickMember(operator);

  const onTheirLine = await session.readTicketOn(LINE);
  const onTheirZone = await session.readTicketOn(ZONE);

  assertEquals(onTheirLine.status, 200);
  assertEquals(onTheirZone.status, 404);
  assertEquals(onTheirZone.body, v2Problems.unknownTicket);
});

Deno.test("Given a demo session opened more than 8 hours ago, when the member reads a ticket of their line, then it answers 401, the session expired", async () => {
  await using system = await createSystemUnderTest();
  await system.reportTicketOnEveryNode();
  const operator = await system.enrolOperatorOn(LINE);
  const session = await system.pickMemberAgo(
    operator,
    DEMO_SESSION_DURATION.add({ minutes: 5 }),
  );

  const { status, wwwAuthenticate, body } = await session.readTicketOn(LINE);

  assertEquals(status, 401);
  assertEquals(wwwAuthenticate, "Member");
  assertEquals(body, v2Problems.invalidDemoSession("expired"));
});

Deno.test("Given a demo session opened just under 8 hours ago, when the member asks who they are, then it still answers", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.enrolOperatorOn(LINE);
  const session = await system.pickMemberAgo(
    operator,
    DEMO_SESSION_DURATION.subtract({ minutes: 5 }),
  );

  const { status } = await session.readMe();

  assertEquals(status, 200);
});

Deno.test("Given a demo session opened more than 8 hours ago, when the member asks who they are, then it answers 401, the session expired", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.enrolOperatorOn(LINE);
  const session = await system.pickMemberAgo(
    operator,
    DEMO_SESSION_DURATION.add({ minutes: 5 }),
  );

  const { status, wwwAuthenticate, body } = await session.readMe();

  assertEquals(status, 401);
  assertEquals(wwwAuthenticate, "Member");
  assertEquals(body, v2Problems.invalidDemoSession("expired"));
});

Deno.test("Given an operator's demo session changed to name their team lead, when it is used, then it answers 401, as any session not signed by the API", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.enrolOperatorOn(LINE);
  const teamLead = await system.enrolTeamLeadOn(ZONE);
  const tampered = await system.pickMemberThenChangeItTo(operator, teamLead);

  const { status, body } = await tampered.readMe();

  assertEquals(status, 401);
  assertEquals(body, v2Problems.invalidDemoSession("malformed"));
});

Deno.test("Given the demo session of a member removed since, when they ask who they are, then it answers 401 and asks to pick a member again", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.enrolOperatorOn(LINE);
  const session = await system.pickMember(operator);
  await system.removeMember(operator);

  const { status, body } = await session.readMe();

  assertEquals(status, 401);
  assertEquals(body, v2Problems.invalidDemoSession("of an unknown member"));
});

Deno.test("Given no credential, when a visitor asks who they are, then it answers 401 and asks for a demo session", async () => {
  await using system = await createSystemUnderTest();

  const { status, wwwAuthenticate, body } = await system
    .askWhoTheyAreWithoutCredential();

  assertEquals(status, 401);
  assertEquals(wwwAuthenticate, "Member");
  assertEquals(body, v2Problems.invalidDemoSession("missing"));
});

Deno.test("Given no member with an id, when a visitor opens a demo session for it, then it answers 404", async () => {
  await using system = await createSystemUnderTest();

  const { status, body } = await system.openDemoSessionForUnknownMember();

  assertEquals(status, 404);
  assertEquals(body, v2Problems.unknownMember);
});

for (const kind of MALFORMED_REQUESTS) {
  Deno.test(`Given a request ${kind}, when a visitor opens a demo session, then it answers 400 and says what to send`, async () => {
    await using system = await createSystemUnderTest();

    const { status, body } = await system.sendMalformedDemoSessionRequest(
      kind,
    );

    assertEquals(status, 400);
    assertEquals(body, v2Problems.invalidDemoSessionRequest);
  });
}

Deno.test("Given an API key, when its integration client asks who it is, then it answers 403: an API key is never a member", async () => {
  await using system = await createSystemUnderTest();
  const client = await system.connectClient({ scope: "Dairy" });

  const { status, body } = await client.readMe();

  assertEquals(status, 403);
  assertEquals(body, v2Problems.notAMember);
});
