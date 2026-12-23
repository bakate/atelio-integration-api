import { createApp } from "../src/app.ts";
import { PROBLEM_CONTENT_TYPE } from "../src/problem.ts";
import { type V1Service, wakeV1 } from "../src/v1-proxy.ts";
import { openTestDatabase } from "./test-database.ts";
import { TEST_SETTINGS } from "./settings.ts";
import { V1_DOWN } from "./v1-service.ts";

const SHORT_TIMEOUT_MILLISECONDS = 100;
const AMPLE_TIMEOUT_MILLISECONDS = 5_000;

type Message = Readonly<{
  headers: Readonly<Record<string, string>>;
  body: string;
}>;
type Call = Message & Readonly<{ method: string; target: string }>;
type Answer = Message & Readonly<{ status: number }>;

export const DETAILED_CALL: Call = {
  method: "POST",
  target: "/v1/tickets/caf%C3%A9?offset=0&title=guard+rail%20&title=",
  headers: {
    authorization: "Token organisation-token",
    "content-type": "application/json",
    "content-length": "18",
    "x-request-id": "42",
  },
  body: '{"title":"Écart"}',
};

export const DETAILED_ANSWER: Answer = {
  status: 409,
  headers: {
    "content-type": "text/plain; charset=utf-8",
    "content-length": "23",
    link: '</v1/tickets?offset=50>; rel="next"',
    "x-legacy": "kept",
  },
  body: "Écart déjà signalé\n",
};

export const REDIRECTION: Answer = {
  status: 301,
  headers: { "content-length": "0", location: "/v1/elsewhere" },
  body: "",
};

export const ANSWER_WITHOUT_BODY: Answer = {
  status: 304,
  headers: { etag: '"1"' },
  body: "",
};

const DEPRECATION_LINK =
  /(?:^|, )<([^>]+)>; rel="deprecation"; type="text\/html"$/;

const readDeprecationDate = (header: string): string | undefined => {
  const [, seconds] = header.match(/^@(\d+)$/) ?? [];
  return seconds &&
    Temporal.Instant.fromEpochMilliseconds(Number(seconds) * 1000).toString();
};

const separateDeprecation = async (response: Response) => {
  const {
    deprecation = "",
    sunset,
    link = "",
    date: _setByTheServer,
    ...headers
  } = Object.fromEntries(response.headers);
  const linkOfV1 = link.replace(DEPRECATION_LINK, "");
  return {
    answer: {
      status: response.status,
      headers: linkOfV1 ? { ...headers, link: linkOfV1 } : headers,
      body: await response.text(),
    },
    deprecation: {
      since: readDeprecationDate(deprecation),
      servedUntil: sunset,
      migrationGuide: link.match(DEPRECATION_LINK)?.[1],
    },
  };
};

// GitHub serves a file of the main branch at /<owner>/<repository>/blob/main/<path>.
const readTitleOfRepositoryPage = async (link: string): Promise<string> => {
  const [, path] = new URL(link).pathname.split("/blob/main/");
  const text = await Deno.readTextFile(
    new URL(`../../${path}`, import.meta.url),
  );
  return text.split("\n")[0];
};

const readProblem = ({ status, headers, body }: Answer): unknown =>
  headers["content-type"] === PROBLEM_CONTENT_TYPE
    ? { ...JSON.parse(body), status }
    : undefined;

// A stand-in, because the real v1 reads no body and is never silent.
type Behaviour = (call: Call) => Response | Promise<Response>;

const gzip = (text: string): ReadableStream<Uint8Array> =>
  new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));

const startAnswer = (
  continueAnswer: (
    answer: ReadableStreamDefaultController<Uint8Array>,
  ) => void = () => {},
): Response =>
  new Response(
    new ReadableStream({
      start: (answer) => answer.enqueue(new TextEncoder().encode('{"count":')),
      pull: continueAnswer,
    }),
  );

const never = <Value>(): Promise<Value> => new Promise(() => {});

const startStandIn = (behave: Behaviour) => {
  const received: Array<Call> = [];
  const stopping = new AbortController();
  const server = Deno.serve(
    { port: 0, onListen: () => {}, signal: stopping.signal },
    async (request) => {
      const { pathname, search } = new URL(request.url);
      const call = {
        method: request.method,
        target: pathname + search,
        headers: Object.fromEntries(request.headers),
        body: await request.text(),
      };
      received.push(call);
      return behave(call);
    },
  );
  return {
    url: `http://127.0.0.1:${server.addr.port}`,
    received,
    stop: () => {
      stopping.abort();
      return server.finished;
    },
  };
};

const behindEntryPoint = async (
  v1: V1Service,
  stopV1: () => Promise<void> = () => Promise.resolve(),
) => {
  const testDatabase = await openTestDatabase();
  const app = createApp(testDatabase.database, { ...TEST_SETTINGS, v1 });

  const callV1 = async (
    { method, target, headers, body }: Partial<Call> = {},
  ) => {
    const response = await app.request(target ?? "/v1/tickets", {
      method,
      headers,
      body,
    });
    const { answer, deprecation } = await separateDeprecation(response);
    return { answer, deprecation, problem: readProblem(answer) };
  };

  return {
    startEntryPoint: () => wakeV1(v1),
    callV1,
    followDeprecationLink: async (): Promise<string | undefined> => {
      const { migrationGuide } = (await callV1()).deprecation;
      return migrationGuide && readTitleOfRepositoryPage(migrationGuide);
    },
    [Symbol.asyncDispose]: async (): Promise<void> => {
      await stopV1();
      await testDatabase[Symbol.asyncDispose]();
    },
  };
};

const systemWithV1 = async (
  behave: Behaviour,
  timeoutMilliseconds = AMPLE_TIMEOUT_MILLISECONDS,
) => {
  const { url, received, stop } = startStandIn(behave);
  const system = await behindEntryPoint({ url, timeoutMilliseconds }, stop);
  return { ...system, callsReceivedByV1: received };
};

export const createSystemUnderTest = {
  v1Answering: (
    { status, headers, body }: Answer = DETAILED_ANSWER,
  ) => systemWithV1(() => new Response(body || null, { status, headers })),
  v1AnsweringCompressed: (body: string) =>
    systemWithV1(() =>
      new Response(gzip(body), { headers: { "Content-Encoding": "gzip" } })
    ),
  v1Asleep: () => systemWithV1(() => never(), SHORT_TIMEOUT_MILLISECONDS),
  v1FallingSilentHalfway: () =>
    systemWithV1(() => startAnswer(), SHORT_TIMEOUT_MILLISECONDS),
  v1HangingUpHalfway: () =>
    systemWithV1(() =>
      startAnswer((answer) => answer.error(new Error("v1 crashed")))
    ),
  v1Down: () => behindEntryPoint(V1_DOWN),
};
