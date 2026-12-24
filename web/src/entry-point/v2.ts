import { computed, shallowRef } from "vue";
import { z } from "zod";
import { LOCAL_ENTRY_POINT_URL } from "../local.ts";
import { fetchTraced } from "./call-trace.ts";

const EntryPointUrl = z
  .url({
    protocol: /^https?$/,
    error: "VITE_ENTRY_POINT_URL must be the HTTP URL of the entry point.",
  })
  .default(LOCAL_ENTRY_POINT_URL);

const ENTRY_POINT_URL = EntryPointUrl.parse(
  import.meta.env.VITE_ENTRY_POINT_URL,
);

export const ROLES = ["operator", "team_lead"] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "tickets:read",
  "tickets:report",
  "tickets:take-on",
  "tickets:resolve",
  "tickets:verify",
  "huddles:run",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const KnownPermission = z.enum(PERMISSIONS);

const isKnownPermission = (permission: string): permission is Permission =>
  KnownPermission.safeParse(permission).success;

export const Member = z.object({
  id: z.number(),
  name: z.string(),
  role: z.enum(ROLES),
  // v2 may grant a permission this app does not know yet: it is ignored, not a reason to refuse the member.
  permissions: z
    .array(z.string())
    .readonly()
    .transform((all): ReadonlyArray<Permission> =>
      all.filter(isKnownPermission),
    ),
  branch: z.object({ node_id: z.number(), name: z.string() }),
});

export type Member = Readonly<z.infer<typeof Member>>;

export type MemberAsSent = Readonly<z.input<typeof Member>>;

const OpenedDemoSession = z.object({ token: z.string() });

export type V2Request<Body> = Readonly<{
  path: string;
  schema: z.ZodType<Body>;
  /** Sent as JSON in a POST; without it, the call is a GET. */
  post?: unknown;
  /** The `ETag` of the version the call acts on. */
  ifMatch?: string;
  /** The key a report is sent with, created with its draft: v2 records it once. */
  idempotencyKey?: string;
  signal?: AbortSignal;
}>;

/**
 * Never throws: an unreachable entry point or an unexpected body is `failed`. A refusal keeps its
 * body, for a schema to read.
 */
export type V2Answer<Body> = Readonly<
  | { outcome: "answered"; body: Body }
  | { outcome: "refused"; status: number; body: unknown }
  | { outcome: "failed" }
>;

const readRefusal = async (response: Response): Promise<unknown> => {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
};

const send = async <Body>(
  { path, schema, post, ifMatch, idempotencyKey, signal }: V2Request<Body>,
  token: string | undefined,
): Promise<V2Answer<Body>> => {
  const headers = new Headers();
  if (post !== undefined) headers.set("Content-Type", "application/json");
  if (token !== undefined) headers.set("Authorization", `Member ${token}`);
  if (ifMatch !== undefined) headers.set("If-Match", ifMatch);
  if (idempotencyKey !== undefined) {
    headers.set("Idempotency-Key", idempotencyKey);
  }
  const response = await fetchTraced(new URL(path, ENTRY_POINT_URL), {
    method: post === undefined ? "GET" : "POST",
    headers,
    body: post === undefined ? null : JSON.stringify(post),
    signal: signal ?? null,
  });
  if (response === undefined) return { outcome: "failed" };
  if (!response.ok) {
    return {
      outcome: "refused",
      status: response.status,
      body: await readRefusal(response),
    };
  }
  try {
    const body = schema.safeParse(await response.json());
    return body.success
      ? { outcome: "answered", body: body.data }
      : { outcome: "failed" };
  } catch {
    return { outcome: "failed" };
  }
};

type DemoSession = Readonly<{ token: string; member: Member }>;

const session = shallowRef<DemoSession>();

/** The member every call acts as, once a visitor picked one. */
export const actingMember = computed(() => session.value?.member);

/** Calls v2 as the acting member, if there is one. */
export const callV2 = <Body>(
  request: V2Request<Body>,
): Promise<V2Answer<Body>> => send(request, session.value?.token);

export type Opening = Readonly<{
  outcome: "opened" | "failed" | "overtaken";
}>;

let latestOpening = 0;

/**
 * Replaces the session with one for this member, or with none if it fails. An opening overtaken by
 * a later one changes nothing, whichever answers last.
 */
export const openDemoSession = async (memberId: number): Promise<Opening> => {
  latestOpening += 1;
  const thisOpening = latestOpening;
  const opened = await send(
    {
      path: "/v2/demo-sessions",
      schema: OpenedDemoSession,
      post: { member_id: memberId },
    },
    undefined,
  );
  const me =
    opened.outcome === "answered"
      ? await send({ path: "/v2/me", schema: Member }, opened.body.token)
      : undefined;
  if (thisOpening !== latestOpening) return { outcome: "overtaken" };
  if (opened.outcome !== "answered" || me?.outcome !== "answered") {
    session.value = undefined;
    return { outcome: "failed" };
  }
  session.value = { token: opened.body.token, member: me.body };
  return { outcome: "opened" };
};
