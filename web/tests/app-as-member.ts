import { type DOMWrapper, mount, type VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import { nextTick } from "vue";
import {
  type Member,
  type MemberAsSent,
  PERMISSIONS,
} from "../src/entry-point/v2.ts";
import { TOAST_HOTKEY } from "../src/design/toasts.ts";
import { i18n } from "../src/i18n.ts";
import { SCREEN_NAMES, type Screen } from "../src/shop-floor/screens.ts";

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
  permissions: PERMISSIONS,
  branch: { node_id: 58, name: "Packaging" },
};

export const notAnsweredYet = () => new Promise<Response>(() => {});

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

type AnswerOtherCalls = (input: URL, init?: RequestInit) => Promise<Response>;

const OPENING_ANSWERS = new Map<string, (member: MemberAsSent) => Response>([
  ["/v2/members", (member) => json({ data: [member] })],
  ["/v2/demo-sessions", (member) => json({ token: String(member.id) })],
  ["/v2/me", (member) => json(member)],
]);

export type V2Call = Readonly<{ url: URL; headers: Headers }>;

const openTheAppAs = async (
  member: MemberAsSent,
  settle: () => Promise<unknown>,
): Promise<VueWrapper> => {
  // A new app, so that no session is left from another scenario.
  vi.resetModules();
  const [{ default: App }, { i18n }] = await Promise.all([
    import("../src/App.vue"),
    import("../src/i18n.ts"),
  ]);
  // Attached, so that the focus moves as in a browser.
  const app = mount(App, {
    attachTo: document.body,
    global: { plugins: [i18n] },
  });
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
  member: MemberAsSent,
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

export const tabNameOf = (screen: Screen): string =>
  i18n.global.t(SCREEN_NAMES[screen]);

export const tabsOn = (app: VueWrapper): ReadonlyArray<DOMWrapper<Element>> =>
  app.findAll('[role="tab"]');

export const chooseTab = async (app: VueWrapper, screen: Screen) => {
  const tab = tabsOn(app).find((each) => each.text() === tabNameOf(screen));
  if (!tab) throw new Error(`The app offers no ${tabNameOf(screen)} tab.`);
  // reka-ui chooses a tab when the mouse button goes down, not on click.
  await tab.trigger("mousedown");
};

const TOASTS_REGION = i18n.global.t("toasts.viewport", {
  hotkey: TOAST_HOTKEY,
});

const toastRegion = (app: VueWrapper) => {
  const region = app
    .findAll('[role="region"]')
    .find((each) => each.attributes("aria-label") === TOASTS_REGION);
  if (!region) throw new Error("The app shows no toast region.");
  return region;
};

export const toastsShown = (app: VueWrapper): ReadonlyArray<string> =>
  toastRegion(app)
    .findAll("li")
    .map((toast) => toast.text());

export const dismissTheFirstToast = async (app: VueWrapper) => {
  await toastRegion(app)
    .get(`button[aria-label="${i18n.global.t("toasts.dismiss")}"]`)
    .trigger("click");
};

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(resolve));

// reka-ui fills its live region two frames after a toast opens, after the label every toast shares.
export const toastsAnnounced = async (
  app: VueWrapper,
): Promise<ReadonlyArray<string>> => {
  await nextFrame();
  await nextFrame();
  await nextTick();
  return app
    .findAll('[aria-live="assertive"]')
    .map((live) =>
      live.text().replace(i18n.global.t("toasts.label"), "").trim(),
    );
};
