import { createApp } from "./app.ts";
import { connect, databaseUrl } from "./database.ts";
import { readSettings } from "./settings.ts";
import { checkSettledTimeIsVisible } from "./settled-time.ts";
import { wakeV1 } from "./v1-proxy.ts";

const settings = readSettings();
const { database } = connect(databaseUrl());
await checkSettledTimeIsVisible(database);

wakeV1(settings.v1);
Deno.serve(createApp(database, settings).fetch);
