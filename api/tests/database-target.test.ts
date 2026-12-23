import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import { LOCAL_DATABASE_URL } from "../src/database.ts";
import { createSystemUnderTest } from "./database-target.system.ts";

Deno.test("Given a database setting with a user, a password and connection options, when a command names its target, then it shows the host and the database only", () => {
  const system = createSystemUnderTest();
  system.givenDatabaseSetting(
    "postgres://neondb_owner:s3cret-passw0rd@ep-quiet-sun-123456.eu-central-1.aws.neon.tech:5432/neondb?sslmode=require&channel_binding=require",
  );

  const { announcement } = system.nameTarget();

  assertEquals(
    announcement,
    "Writing to the database neondb on ep-quiet-sun-123456.eu-central-1.aws.neon.tech:5432, from DATABASE_URL.",
  );
});

Deno.test("Given no database setting, when a command names its target, then it says the local default is used because DATABASE_URL is not set", () => {
  const system = createSystemUnderTest();

  const { url, announcement } = system.nameTarget();

  assertEquals(url, LOCAL_DATABASE_URL);
  assertEquals(
    announcement,
    "Writing to the database app on localhost:5433, the local default, because DATABASE_URL is not set.",
  );
});

Deno.test("Given a database setting that is not a PostgreSQL URL, when a command names its target, then it refuses and says what DATABASE_URL must be", () => {
  const system = createSystemUnderTest();
  system.givenDatabaseSetting(
    "neondb_owner:s3cret@ep-quiet-sun.neon.tech/neondb",
  );

  const refusal = assertThrows(() => system.nameTarget());

  assertStringIncludes(String(refusal), "DATABASE_URL must be a postgres://");
});
