import { mount, type VueWrapper } from "@vue/test-utils";
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import { FAKED_TIMERS, nextTurns } from "./indexed-db.ts";

const OPERATOR = {
  id: 2,
  name: "Lou Mercier",
  role: "operator",
  permissions: ["tickets:read", "tickets:report"],
  branch: { node_id: 5, name: "Line 1" },
} as const;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

export const createSystemUnderTest = () => {
  vi.useFakeTimers({ toFake: [...FAKED_TIMERS] });
  vi.stubGlobal("indexedDB", new IDBFactory());
  // Without a service worker, out of scope, the app cannot load without network: going offline
  // cuts what reports need, v2's tickets.
  let networkCut = false;
  let calls = 0;
  const fakeEntryPoint = (input: URL) => {
    calls += 1;
    switch (input.pathname) {
      case "/v2/members":
        return Promise.resolve(json({ data: [OPERATOR] }));
      case "/v2/demo-sessions":
        return Promise.resolve(json({ token: "operator" }));
      case "/v2/me":
        return Promise.resolve(json(OPERATOR));
      case "/v2/lines":
        return Promise.resolve(
          json({ data: [{ node_id: 5, name: "Line 1" }] }),
        );
      case "/v2/tickets":
        return networkCut
          ? Promise.reject(new TypeError("Failed to fetch"))
          : Promise.resolve(json({ id: 1 }, 201));
      default:
        return Promise.resolve(json({}));
    }
  };
  vi.stubGlobal("fetch", vi.fn(fakeEntryPoint));
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => !networkCut);
  let app: VueWrapper | undefined;

  const opened = (): VueWrapper => {
    if (!app) throw new Error("Open the app first.");
    return app;
  };

  const goOffline = async () => {
    networkCut = true;
    window.dispatchEvent(new Event("offline"));
    await nextTurns();
  };

  const comeBackOnline = async () => {
    networkCut = false;
    window.dispatchEvent(new Event("online"));
    await nextTurns();
  };

  const reportADeviation = async (title: string) => {
    await opened().get('input[type="radio"][value="safety"]').setValue(true);
    await opened().get("#report-title").setValue(title);
    await opened().get("form").trigger("submit");
    await nextTurns();
  };

  const openTheAppAsTheOperator = async () => {
    vi.resetModules();
    const [{ default: App }, { i18n }] = await Promise.all([
      import("../src/App.vue"),
      import("../src/i18n.ts"),
    ]);
    app = mount(App, { global: { plugins: [i18n] } });
    await nextTurns();
    await opened()
      .findAll("li button")
      .find((button) => button.text().startsWith(OPERATOR.name))
      ?.trigger("click");
    await nextTurns();
  };

  return {
    givenTheOperatorActing: openTheAppAsTheOperator,
    pickTheOperator: openTheAppAsTheOperator,
    reopenTheAppAsTheOperator: async () => {
      app?.unmount();
      await openTheAppAsTheOperator();
    },
    givenTheBrowserOffline: goOffline,
    givenADeviationReported: reportADeviation,
    goOffline,
    comeBackOnline,
    reportADeviation,
    waitSeconds: async (seconds: number) => {
      await vi.advanceTimersByTimeAsync(seconds * 1000);
      await nextTurns();
    },
    indicator: () => opened().get('header [role="status"]').text(),
    callsToV2: () => calls,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
