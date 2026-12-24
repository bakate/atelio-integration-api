import type { VueWrapper } from "@vue/test-utils";
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import { json, OPERATOR, stubV2As } from "./app-as-member.ts";
import { FAKED_TIMERS, nextTurns } from "./indexed-db.ts";

export const createSystemUnderTest = () => {
  vi.useFakeTimers({ toFake: [...FAKED_TIMERS] });
  vi.stubGlobal("indexedDB", new IDBFactory());
  // Without a service worker, out of scope, the app cannot load without network: going offline
  // cuts what reports need, v2's tickets.
  let networkCut = false;
  const v2 = stubV2As(OPERATOR, (input) => {
    switch (input.pathname) {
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
  });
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
    app = await v2.openTheApp(nextTurns);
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
    callsToV2: () => v2.calls().length,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
