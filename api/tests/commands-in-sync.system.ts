import { assertEquals, assertExists } from "@std/assert";
import { z } from "zod";
import { createCallers } from "./callers.ts";
import { startEntryPoint } from "./legacy-v1.ts";
import {
  createSiteHierarchy,
  enrolMember,
  nodeIdOf,
} from "./site-hierarchy.ts";

const ORGANISATION_TOKEN = "organisation-token";
const ZONE = "Dairy > Site A > Packaging";
const LINE = "Dairy > Site A > Packaging > Line 1";

const Change = z.looseObject({ id: z.int(), state: z.string().optional() });
const SyncPage = z.object({
  data: z.array(Change),
  next_cursor: z.string(),
  has_more: z.boolean(),
});
const V1Page = z.object({ results: z.array(Change) });

export const createSystemUnderTest = async () => {
  const entryPoint = await startEntryPoint({
    organisationTokens: `${nodeIdOf("Organisation")}=${ORGANISATION_TOKEN}`,
  });
  const { database } = entryPoint;
  const { reportTicketOn } = await createSiteHierarchy(database);
  const { connectClient, pickMember } = createCallers(database);
  await reportTicketOn(ZONE);
  await reportTicketOn(LINE);
  const teamLead = await pickMember(
    await enrolMember(database, { role: "team_lead", node: ZONE }),
  );
  const client = await connectClient({ scope: "Organisation" });

  const syncToTheEnd = async (cursor?: string) => {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    const response = await client.request(`/v2/tickets${query}`);
    assertEquals(response.status, 200);
    const page = SyncPage.parse(await response.json());
    assertEquals(page.has_more, false);
    return page;
  };

  return {
    givenAV2SyncThatEnded: async () => (await syncToTheEnd()).next_cursor,
    nextV2Sync: async (cursor: string) => (await syncToTheEnd(cursor)).data,
    firstPageOfAV1Sync: async () => {
      const response = await fetch(
        `${entryPoint.url}/v1/tickets?offset=0&limit=50`,
        { headers: { Authorization: `Token ${ORGANISATION_TOKEN}` } },
      );
      assertEquals(response.status, 200);
      return V1Page.parse(await response.json()).results;
    },
    // The zone's, which v1 lists after the line's until it changes.
    teamLeadTakesATicketOn: async () => {
      const path = `/v2/tickets/${nodeIdOf(ZONE)}`;
      const etag = (await teamLead.request(path)).headers.get("ETag");
      assertExists(etag);
      const response = await teamLead.request(`${path}/take-on`, {
        method: "POST",
        headers: { "If-Match": etag },
      });
      assertEquals(response.status, 200);
      return { id: nodeIdOf(ZONE) };
    },
    [Symbol.asyncDispose]: () => entryPoint[Symbol.asyncDispose](),
  };
};
