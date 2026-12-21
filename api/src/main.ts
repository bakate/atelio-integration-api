import { createApp } from "./app.ts";
import { connect, databaseUrl } from "./database.ts";

const { database } = connect(databaseUrl());

Deno.serve(createApp(database).fetch);
