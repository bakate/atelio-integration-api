import { createApp } from "./app.ts";
import { connect, databaseUrl } from "./database.ts";
import { v1Service } from "./v1-proxy.ts";

const { database } = connect(databaseUrl());

Deno.serve(createApp(database, v1Service()).fetch);
