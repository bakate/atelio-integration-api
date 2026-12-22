import { z } from "zod";
import type { Collected } from "./tally.ts";

/** What a sync collected, and how many pages it took. */
export type SyncResult = Readonly<{
  pages: number;
  collected: ReadonlyArray<Collected>;
}>;

type SyncRequest = Readonly<{
  entryPoint: string;
  credential: string;
  limit: number;
  /** Called after each page that has another after it, with the number of pages read. */
  betweenPages: (pagesRead: number) => Promise<void>;
}>;

/** One page, and where the next one starts, unless it was the last. */
type Page<Position> = Readonly<{
  collected: ReadonlyArray<Collected>;
  next: Position | undefined;
}>;

type PageReader<Position> = (at: Position) => Promise<Page<Position>>;

const V1Page = z.object({
  next_offset: z.int().nullable(),
  results: z.array(
    z.object({ id: z.int(), node_id: z.int(), updated_at: z.string() }),
  ),
});

const V2Page = z.object({
  data: z.array(
    z.union([
      z.object({ id: z.int(), deleted_at: z.string() }),
      z.object({ id: z.int(), updated_at: z.string() }),
    ]),
  ),
  next_cursor: z.string(),
  has_more: z.boolean(),
});

const fetchPage = async <Body>(
  { url, authorization, schema }: Readonly<
    { url: URL; authorization: string; schema: z.ZodType<Body> }
  >,
): Promise<Body> => {
  const response = await fetch(url, {
    headers: { Authorization: authorization },
  });
  if (!response.ok) {
    throw new Error(
      `${url.pathname} answered ${response.status}: ${await response.text()}`,
    );
  }
  return schema.parse(await response.json());
};

const pageUrl = (
  { entryPoint, path, query }: Readonly<
    { entryPoint: string; path: string; query: Record<string, string> }
  >,
): URL => {
  const url = new URL(path, entryPoint);
  url.search = new URLSearchParams(query).toString();
  return url;
};

/** Reads every page of a sync, letting the writer act between two pages, never after the last. */
const followSync = async <Position>(
  { start, readPage, betweenPages }: Readonly<{
    start: Position;
    readPage: PageReader<Position>;
    betweenPages: SyncRequest["betweenPages"];
  }>,
): Promise<SyncResult> => {
  const collected: Array<Collected> = [];
  let pages = 0;
  let at: Position | undefined = start;
  while (at !== undefined) {
    const page: Page<Position> = await readPage(at);
    pages++;
    collected.push(...page.collected);
    at = page.next;
    if (at !== undefined) await betweenPages(pages);
  }
  return { pages, collected };
};

/**
 * Syncs as a v1 client does: by offset, latest update first, with the organisation token. It keeps
 * only the tickets of the given nodes, since the token sees every site of the organisation.
 */
export const syncThroughV1 = (
  { entryPoint, credential, limit, betweenPages, nodeIds }:
    & SyncRequest
    & Readonly<{ nodeIds: ReadonlySet<number> }>,
): Promise<SyncResult> =>
  followSync({
    start: 0,
    betweenPages,
    readPage: async (offset: number) => {
      const { results, next_offset } = await fetchPage({
        url: pageUrl({
          entryPoint,
          path: "/v1/tickets",
          query: { offset: String(offset), limit: String(limit) },
        }),
        authorization: `Token ${credential}`,
        schema: V1Page,
      });
      return {
        collected: results
          .filter(({ node_id }) => nodeIds.has(node_id))
          .map(({ id, updated_at }) => ({
            id,
            version: updated_at,
            deleted: false,
          })),
        next: next_offset ?? undefined,
      };
    },
  });

type V2Position = Readonly<{ cursor?: string }>;

/** Syncs as a v2 client does: by cursor, with an API key scoped to the division. */
export const syncThroughV2 = (
  { entryPoint, credential, limit, betweenPages }: SyncRequest,
): Promise<SyncResult> =>
  followSync({
    start: {},
    betweenPages,
    readPage: async ({ cursor }: V2Position) => {
      const { data, next_cursor, has_more } = await fetchPage({
        url: pageUrl({
          entryPoint,
          path: "/v2/tickets",
          query: { limit: String(limit), ...(cursor && { cursor }) },
        }),
        authorization: `Bearer ${credential}`,
        schema: V2Page,
      });
      return {
        collected: data.map((change) =>
          "deleted_at" in change
            ? { id: change.id, version: change.deleted_at, deleted: true }
            : { id: change.id, version: change.updated_at, deleted: false }
        ),
        next: has_more ? { cursor: next_cursor } : undefined,
      };
    },
  });
