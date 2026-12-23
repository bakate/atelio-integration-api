import { z } from "zod";
import { createApp } from "../src/app.ts";
import { DESCRIPTION_PATH, REFERENCE_PATH } from "../src/reference.ts";
import { openTestDatabase } from "./test-database.ts";
import { TEST_SETTINGS } from "./settings.ts";

const Operation = z.object({
  security: z.array(z.record(z.string(), z.array(z.string()))),
  responses: z.record(z.string(), z.unknown()),
});

const SyncRefusals = z.object({
  content: z.record(
    z.string(),
    z.object({
      examples: z.record(
        z.string(),
        z.object({ value: z.object({ detail: z.string() }) }),
      ),
    }),
  ),
});

const Description = z.object({
  openapi: z.string(),
  paths: z.record(z.string(), z.record(z.string(), Operation)),
  components: z.object({
    securitySchemes: z.record(
      z.string(),
      z.object({ type: z.string(), scheme: z.string().optional() }),
    ),
    schemas: z.record(z.string(), z.unknown()),
  }),
});

type Description = z.infer<typeof Description>;

const documentedStatuses = ({ paths }: Description) =>
  Object.fromEntries(
    Object.entries(paths).flatMap(([path, operations]) =>
      Object.entries(operations).map(([method, { responses }]) => [
        `${method.toUpperCase()} ${path}`,
        Object.keys(responses),
      ])
    ),
  );

const documentedSecurity = ({ paths, components }: Description) => ({
  schemes: components.securitySchemes,
  byOperation: Object.fromEntries(
    Object.entries(paths).flatMap(([path, operations]) =>
      Object.entries(operations).map(([method, { security }]) => [
        `${method.toUpperCase()} ${path}`,
        security,
      ])
    ),
  ),
});

const SCHEMA_REFERENCE = /"#\/components\/schemas\/(\w+)"/g;

const referencedSchemas = (description: unknown) =>
  [
    ...new Set(
      JSON.stringify(description).matchAll(SCHEMA_REFERENCE).map(([, name]) =>
        name
      ),
    ),
  ].toSorted();

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const app = createApp(testDatabase.database, TEST_SETTINGS);

  const readRawDescription = async (): Promise<unknown> =>
    (await app.request(DESCRIPTION_PATH)).json();
  const readDescription = async (): Promise<Description> =>
    Description.parse(await readRawDescription());

  return {
    openReference: async () => {
      const page = await app.request(REFERENCE_PATH);
      return {
        status: page.status,
        contentType: page.headers.get("Content-Type"),
        html: await page.text(),
      };
    },
    readDocumentedStatuses: async () =>
      documentedStatuses(await readDescription()),
    readDocumentedSecurity: async () =>
      documentedSecurity(await readDescription()),
    readDocumentedSyncRefusals: async (): Promise<ReadonlyArray<string>> => {
      const { paths } = await readDescription();
      const { content } = SyncRefusals.parse(
        paths["/v2/tickets"].get.responses["400"],
      );
      return Object.values(content).flatMap(({ examples }) =>
        Object.values(examples).map(({ value }) => value.detail)
      );
    },
    readUndescribedSchemas: async (): Promise<ReadonlyArray<string>> => {
      const raw = await readRawDescription();
      const described = new Set(
        Object.keys(Description.parse(raw).components.schemas),
      );
      return referencedSchemas(raw).filter((name) => !described.has(name));
    },
    readDocumentedSchemas: async () =>
      Object.keys((await readDescription()).components.schemas),
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
