import { createApp } from "./app.ts";
import { connect, databaseUrl } from "./database.ts";
import { checkSettledTimeIsVisible } from "./settled-time.ts";
import { v1Service, wakeV1 } from "./v1-proxy.ts";

const v1 = v1Service();
const { database } = connect(databaseUrl());
await checkSettledTimeIsVisible(database);

wakeV1(v1);
Deno.serve(createApp(database, v1).fetch);
