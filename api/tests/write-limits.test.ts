import { assertEquals } from "@std/assert";
import { v2Problems } from "../src/problem.ts";
import { WRITE_LIMITS } from "../src/write-limits.ts";
import {
  AN_ADDRESS,
  ANOTHER_ADDRESS,
  createSystemUnderTest,
} from "./write-limits.system.ts";

const SESSION_LIMIT = WRITE_LIMITS["demo session"];
const ADDRESS_LIMIT = WRITE_LIMITS["address"];

const accepted = (writes: number) => Array(writes).fill(200);

Deno.test("Given a member who reached their demo session's limit of writes, when they write again, then it answers 429 with the seconds to wait in Retry-After", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.operatorFrom(AN_ADDRESS);
  await operator.givenReachedTheirLimit();

  const answer = await operator.report();

  assertEquals(answer, {
    status: 429,
    retryAfter: String(SESSION_LIMIT.per.total("seconds")),
    problem: v2Problems.tooManyWrites("demo session", SESSION_LIMIT),
  });
});

Deno.test("Given a member who reached their limit, when they report a new deviation, then nothing is recorded", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.operatorFrom(AN_ADDRESS);
  await operator.givenReachedTheirLimit();

  await operator.reportANewDeviation("Seal not airtight");

  assertEquals(await operator.readTicketTitles(), ["Guard rail missing"]);
});

Deno.test("Given a member who reached their limit, when part of the window has passed, then Retry-After counts only the seconds left", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.operatorFrom(AN_ADDRESS);
  await operator.givenReachedTheirLimit();
  system.givenTimePassed(Temporal.Duration.from({ seconds: 45 }));

  const { retryAfter } = await operator.report();

  assertEquals(retryAfter, String(SESSION_LIMIT.per.total("seconds") - 45));
});

Deno.test("Given a member who reached their limit, when they read the tickets of their branch, then reads are not limited", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.operatorFrom(AN_ADDRESS);
  await operator.givenReachedTheirLimit();

  const { status } = await operator.readTickets();

  assertEquals(status, 200);
});

Deno.test("Given a member refused for too many writes, when the limit's window has passed, then their next write is accepted", async () => {
  await using system = await createSystemUnderTest();
  const operator = await system.operatorFrom(AN_ADDRESS);
  await operator.givenReachedTheirLimit();
  await operator.report();
  system.givenTimePassed(SESSION_LIMIT.per);

  const { status } = await operator.report();

  assertEquals(status, 200);
});

Deno.test("Given a member who reached their limit, when another member of the same address writes, then the write is accepted", async () => {
  await using system = await createSystemUnderTest();
  await (await system.operatorFrom(AN_ADDRESS)).givenReachedTheirLimit();
  const colleague = await system.operatorFrom(AN_ADDRESS);

  const { status } = await colleague.report();

  assertEquals(status, 200);
});

Deno.test("Given a member whose writes their session's limit refused, when their colleagues at the same address write, then the refused writes used up nothing of the address's limit", async () => {
  await using system = await createSystemUnderTest();
  const flooding = await system.operatorFrom(AN_ADDRESS);
  await flooding.reportTimes(ADDRESS_LIMIT.writes);
  const colleague = await system.operatorFrom(AN_ADDRESS);
  const remaining = ADDRESS_LIMIT.writes - SESSION_LIMIT.writes;

  const statuses = await colleague.reportTimes(
    Math.min(remaining, SESSION_LIMIT.writes),
  );

  assertEquals(statuses, accepted(Math.min(remaining, SESSION_LIMIT.writes)));
});

Deno.test("Given an address whose demo sessions reached its limit of writes, when a new session from it writes, then it answers 429", async () => {
  await using system = await createSystemUnderTest();
  await system.givenAddressReachedItsLimit(AN_ADDRESS);
  const newcomer = await system.operatorFrom(AN_ADDRESS);

  const answer = await newcomer.report();

  assertEquals(answer.status, 429);
  assertEquals(
    answer.problem,
    v2Problems.tooManyWrites("address", ADDRESS_LIMIT),
  );
});

Deno.test("Given an address that reached its limit, when a member there reads the tickets of their branch, then reads are not limited", async () => {
  await using system = await createSystemUnderTest();
  await system.givenAddressReachedItsLimit(AN_ADDRESS);
  const member = await system.operatorFrom(AN_ADDRESS);

  const { status } = await member.readTickets();

  assertEquals(status, 200);
});

Deno.test("Given an address that reached its limit, when a member from another address writes, then the write is accepted", async () => {
  await using system = await createSystemUnderTest();
  await system.givenAddressReachedItsLimit(AN_ADDRESS);
  const elsewhere = await system.operatorFrom(ANOTHER_ADDRESS);

  const { status } = await elsewhere.report();

  assertEquals(status, 200);
});

Deno.test("Given an address that reached its limit, when a visitor there opens a demo session, then it answers 429, so that new sessions do not lift the limit", async () => {
  await using system = await createSystemUnderTest();
  await system.givenAddressReachedItsLimit(AN_ADDRESS);

  const { status } = await system.openDemoSessionFrom(AN_ADDRESS);

  assertEquals(status, 429);
});

Deno.test("Given the demonstration reached its limit of writes from many addresses, when a visitor from yet another address opens a demo session, then it answers 429, so that a client lying about its address cannot flood it", async () => {
  await using system = await createSystemUnderTest();
  await system.givenDemonstrationReachedItsLimit();

  const answer = await system.openDemoSessionFrom(ANOTHER_ADDRESS);

  assertEquals(answer.status, 429);
  assertEquals(
    answer.problem,
    v2Problems.tooManyWrites("demonstration", WRITE_LIMITS.demonstration),
  );
});
