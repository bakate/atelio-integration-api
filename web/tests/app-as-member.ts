import { mount, type VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import type { Member } from "../src/entry-point/v2.ts";

export const OPERATOR: Member = {
  id: 2,
  name: "Lou Mercier",
  role: "operator",
  permissions: ["tickets:read", "tickets:report"],
  branch: { node_id: 5, name: "Line 1" },
};

export const TEAM_LEAD: Member = {
  id: 1,
  name: "Robin Martin",
  role: "team_lead",
  permissions: ["tickets:read", "huddles:run"],
  branch: { node_id: 58, name: "Packaging" },
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

type AnswerOtherCalls = (input: URL, init?: RequestInit) => Promise<Response>;

const OPENING_ANSWERS = new Map<string, (member: Member) => Response>([
  ["/v2/members", (member) => json({ data: [member] })],
  ["/v2/demo-sessions", (member) => json({ token: String(member.id) })],
  ["/v2/me", (member) => json(member)],
]);

export type V2Call = Readonly<{ url: URL; headers: Headers }>;

const openTheAppAs = async (
  member: Member,
  settle: () => Promise<unknown>,
): Promise<VueWrapper> => {
  // A new app, so that no session is left from another scenario.
  vi.resetModules();
  const [{ default: App }, { i18n }] = await Promise.all([
    import("../src/App.vue"),
    import("../src/i18n.ts"),
  ]);
  const app = mount(App, { global: { plugins: [i18n] } });
  await settle();
  const offered = app
    .findAll("li button")
    .find((button) => button.text().startsWith(member.name));
  if (!offered) {
    app.unmount();
    throw new Error(`The app offers no ${member.name} to pick.`);
  }
  await offered.trigger("click");
  await settle();
  return app;
};

export const stubV2As = (
  member: Member,
  answerOtherCalls: AnswerOtherCalls,
) => {
  const v2 = vi.fn((input: URL, init?: RequestInit) => {
    const answerOpening = OPENING_ANSWERS.get(input.pathname);
    return answerOpening
      ? Promise.resolve(answerOpening(member))
      : answerOtherCalls(input, init);
  });
  vi.stubGlobal("fetch", v2);
  return {
    openTheApp: (settle: () => Promise<unknown>) =>
      openTheAppAs(member, settle),
    calls: (): ReadonlyArray<V2Call> =>
      v2.mock.calls.map(([url, init]) => ({
        url,
        headers: new Headers(init?.headers),
      })),
  };
};
