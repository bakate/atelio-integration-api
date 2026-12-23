import { z } from "zod";
import {
  CLIENT_ADDRESS_HEADER,
  RETRY_AFTER_HEADER,
  WRITE_LIMITS,
} from "../src/write-limits.ts";
import { type Caller, createCallers } from "./callers.ts";
import { TEST_SETTINGS } from "./settings.ts";
import {
  createSiteHierarchy,
  enrolMember,
  nodeIdOf,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";

export const AN_ADDRESS = "203.0.113.7";
export const ANOTHER_ADDRESS = "198.51.100.23";

const LINE = "Dairy > Site A > Packaging > Line 1";

const SESSION_LIMIT = WRITE_LIMITS["demo session"];

const Problem = z.object({
  status: z.int(),
  title: z.string(),
  detail: z.string(),
});
const Changes = z.object({ data: z.array(z.object({ title: z.string() })) });

type Answer = Readonly<{
  status: number;
  retryAfter: string | null;
  problem: z.infer<typeof Problem> | undefined;
}>;

const readAnswer = async (response: Response): Promise<Answer> => ({
  status: response.status,
  retryAfter: response.headers.get(RETRY_AFTER_HEADER),
  problem: Problem.safeParse(await response.json()).data,
});

const fromAddress = (caller: Caller, address: string): Caller => ({
  request: (path, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set(CLIENT_ADDRESS_HEADER, `${address}, 10.0.0.1`);
    return caller.request(path, { ...init, headers });
  },
});

const sessionsToFill = (limit: number): number =>
  Math.ceil(limit / SESSION_LIMIT.writes);

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  await createSiteHierarchy(database);
  let now = Temporal.Instant.from("2026-12-23T08:00:00Z");
  const { anyone, pickMember } = createCallers(database, {
    ...TEST_SETTINGS,
    clock: () => now,
  });

  const draftKey = crypto.randomUUID();
  const report = async (
    caller: Caller,
    { title = "Guard rail missing", key = draftKey } = {},
  ): Promise<Answer> =>
    readAnswer(
      await caller.request("/v2/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({
          node_id: nodeIdOf(LINE),
          category: "safety",
          title,
        }),
      }),
    );

  const operatorFrom = async (address: string) => {
    const operator = await enrolMember(database, {
      role: "operator",
      node: LINE,
    });
    const session = fromAddress(await pickMember(operator), address);
    const reportTimes = async (times: number) => {
      const statuses: Array<number> = [];
      for (let write = 0; write < times; write++) {
        statuses.push((await report(session)).status);
      }
      return statuses;
    };
    return {
      report: () => report(session),
      reportANewDeviation: (title: string) =>
        report(session, { title, key: crypto.randomUUID() }),
      reportTimes,
      givenReachedTheirLimit: async (): Promise<void> => {
        await reportTimes(SESSION_LIMIT.writes);
      },
      readTickets: async (): Promise<Answer> =>
        readAnswer(await session.request("/v2/tickets")),
      readTicketTitles: async (): Promise<ReadonlyArray<string>> => {
        const response = await session.request("/v2/tickets");
        return Changes.parse(await response.json()).data.map(({ title }) =>
          title
        );
      },
    };
  };

  return {
    operatorFrom,
    givenAddressReachedItsLimit: async (address: string): Promise<void> => {
      const sessions = sessionsToFill(WRITE_LIMITS.address.writes);
      for (let session = 0; session < sessions; session++) {
        await (await operatorFrom(address)).givenReachedTheirLimit();
      }
    },
    givenDemonstrationReachedItsLimit: async (): Promise<void> => {
      const addresses = sessionsToFill(WRITE_LIMITS.demonstration.writes);
      for (let address = 0; address < addresses; address++) {
        await (await operatorFrom(`192.0.2.${address}`))
          .givenReachedTheirLimit();
      }
    },
    openDemoSessionFrom: async (address: string): Promise<Answer> => {
      const operator = await enrolMember(database, {
        role: "operator",
        node: LINE,
      });
      return readAnswer(
        await fromAddress(anyone, address).request("/v2/demo-sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ member_id: operator.id }),
        }),
      );
    },
    givenTimePassed: (duration: Temporal.Duration): void => {
      now = now.add(duration);
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
