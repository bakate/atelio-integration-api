import { type ApiKey, authenticate as authenticateApiKey } from "./api-keys.ts";
import type { Database } from "./database.ts";
import { authenticateDemoSession } from "./demo-sessions.ts";
import { type Member, memberAsCaller } from "./members.ts";
import { type Problem, v2Problems } from "./problem.ts";
import type { Caller } from "./scope.ts";

export type Authenticated =
  | Readonly<{ credential: "API key"; caller: Caller; apiKey: ApiKey }>
  | Readonly<{ credential: "demo session"; caller: Caller; member: Member }>;

export type Credential = Authenticated["credential"];

type Challenge = "Bearer" | "Member";

export type Refusal = Readonly<{ problem: Problem; challenge: Challenge }>;

export type Authentication =
  | Readonly<{ outcome: "authenticated"; authenticated: Authenticated }>
  | Readonly<{ outcome: "refused" } & Refusal>
  | Readonly<{ outcome: "missing" }>;

type Scheme = (
  database: Database,
  credential: Readonly<{ value: string; now: Temporal.Instant }>,
) => Promise<Authentication>;

export const API_KEY_EXPECTED: Refusal = {
  problem: v2Problems.invalidApiKey,
  challenge: "Bearer",
};

export const DEMO_SESSION_EXPECTED: Refusal = {
  problem: v2Problems.invalidDemoSession("missing"),
  challenge: "Member",
};

const bearer: Scheme = async (database, { value }) => {
  const apiKey = await authenticateApiKey(database, value);
  return apiKey
    ? {
      outcome: "authenticated",
      authenticated: { credential: "API key", caller: apiKey, apiKey },
    }
    : { outcome: "refused", ...API_KEY_EXPECTED };
};

const memberScheme: Scheme = async (database, { value, now }) => {
  const session = await authenticateDemoSession(database, {
    token: value,
    now,
  });
  return session.outcome === "authenticated"
    ? {
      outcome: "authenticated",
      authenticated: {
        credential: "demo session",
        caller: memberAsCaller(session.member),
        member: session.member,
      },
    }
    : {
      outcome: "refused",
      problem: v2Problems.invalidDemoSession(session.outcome),
      challenge: "Member",
    };
};

// RFC 9110: the scheme of a credential is case-insensitive.
const SCHEMES = {
  bearer,
  member: memberScheme,
} as const satisfies Record<Lowercase<Challenge>, Scheme>;

const isScheme = (scheme: string): scheme is keyof typeof SCHEMES =>
  Object.hasOwn(SCHEMES, scheme);

const CREDENTIAL = /^(\S+) +(\S+)$/;

type PresentedCredential = Readonly<
  { scheme: keyof typeof SCHEMES; value: string }
>;

export const readCredential = (
  authorization: string | undefined,
): PresentedCredential | undefined => {
  const [, scheme = "", value = ""] = authorization?.match(CREDENTIAL) ?? [];
  const lowerCase = scheme.toLowerCase();
  return isScheme(lowerCase) ? { scheme: lowerCase, value } : undefined;
};

export const authenticateRequest = (
  database: Database,
  { authorization, now }: Readonly<
    { authorization?: string; now: Temporal.Instant }
  >,
): Promise<Authentication> => {
  const credential = readCredential(authorization);
  return credential
    ? SCHEMES[credential.scheme](database, { value: credential.value, now })
    : Promise.resolve({ outcome: "missing" });
};
