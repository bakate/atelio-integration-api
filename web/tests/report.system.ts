import { mount, type VueWrapper } from "@vue/test-utils";
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import { LOCAL_ENTRY_POINT_URL } from "../src/local.ts";
import en from "../src/locales/en.json" with { type: "json" };
import type { QueuedReport } from "../src/report/send-queue.ts";

const OPERATOR = {
  id: 2,
  name: "Lou Mercier",
  role: "operator",
  permissions: ["tickets:read", "tickets:report"],
  branch: { node_id: 5, name: "Line 1" },
} as const;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const answerAfter = (seconds: number, answer: () => Response) =>
  new Promise<Response>((resolve) =>
    setTimeout(() => resolve(answer()), seconds * 1000),
  );

// IndexedDB schedules its work outside the faked timers: the draft is kept in real turns of the loop.
const FAKED_TIMERS = ["setTimeout", "clearTimeout", "performance"] as const;
const TURNS_TO_KEEP_A_DRAFT = 20;
const realSetTimeout = globalThis.setTimeout;

const nextTurns = async () => {
  for (let turn = 0; turn < TURNS_TO_KEEP_A_DRAFT; turn += 1) {
    await new Promise((resolve) => realSetTimeout(resolve, 0));
    await vi.advanceTimersByTimeAsync(0);
  }
};

export const createSystemUnderTest = () => {
  vi.useFakeTimers({ toFake: [...FAKED_TIMERS] });
  vi.stubGlobal("indexedDB", new IDBFactory());
  const secondsToAnswerReports: Array<number> = [];
  const secondsOfEachReportSent: Array<number> = [];
  let reportStatus = 201;
  let networkCut = false;
  const calls: Array<Readonly<{ origin: string; traced: boolean }>> = [];
  const fakeEntryPoint = (input: URL, init?: RequestInit) => {
    calls.push({
      origin: input.origin,
      traced: new Headers(init?.headers).has("traceparent"),
    });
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
        secondsOfEachReportSent.push(performance.now() / 1000);
        if (networkCut) return Promise.reject(new TypeError("Failed to fetch"));
        return answerAfter(secondsToAnswerReports.shift() ?? 0, () =>
          json({ id: 1 }, reportStatus),
        );
      default:
        return Promise.resolve(json({}));
    }
  };
  vi.stubGlobal("fetch", vi.fn(fakeEntryPoint));
  let app: VueWrapper | undefined;

  const opened = (): VueWrapper => {
    if (!app) throw new Error("Open the app first.");
    return app;
  };
  const titleInput = () => opened().get<HTMLInputElement>("#report-title");

  const writeReport = async (title: string) => {
    await opened().get('input[type="radio"][value="safety"]').setValue(true);
    await titleInput().setValue(title);
  };

  const send = () => opened().get("form").trigger("submit");

  const openTheApp = async () => {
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
    givenReportsAnsweredAfter: (...seconds: ReadonlyArray<number>) => {
      secondsToAnswerReports.push(...seconds);
    },
    givenTheDemoSessionEnded: () => {
      reportStatus = 401;
    },
    givenTheNetworkCut: () => {
      networkCut = true;
    },
    givenTheNetworkRestored: () => {
      networkCut = false;
    },
    givenReportsRefusedAsInvalid: () => {
      reportStatus = 422;
    },
    givenTheOperatorActing: openTheApp,
    reopenTheApp: async () => {
      app?.unmount();
      await openTheApp();
    },
    networkReturns: async () => {
      window.dispatchEvent(new Event("online"));
      await nextTurns();
    },
    writeReport,
    sendWithADoubleTap: async (title: string) => {
      await writeReport(title);
      await send();
      await send();
    },
    send: async () => {
      await send();
      await nextTurns();
    },
    waitSeconds: async (seconds: number) => {
      await vi.advanceTimersByTimeAsync(seconds * 1000);
      await nextTurns();
    },
    secondsBetweenReportsSent: () =>
      secondsOfEachReportSent
        .slice(1)
        .map((seconds, index) =>
          Math.round(seconds - (secondsOfEachReportSent[index] ?? 0)),
        ),
    titleTyped: () => titleInput().element.value,
    notice: () => opened().get(".report__sending").text(),
    reportsSentFromTheDevice: () =>
      opened()
        .findAll(".report__queued > li")
        .map((item) => item.text()),
    waitingMessage: (title: string) =>
      en.report.waiting.replace("{title}", title),
    queuedAs: (
      title: string,
      state: Exclude<QueuedReport["state"], "refused">,
    ) => `${title}${en.report.queue[state]}`,
    queuedAsRefused: (title: string) => `${title}${en.report.queue.refused}`,
    invalidReportMessage: () => en.report.refusals.invalidReport,
    recordedMessage: (title: string) =>
      en.report.recorded.replace("{title}", title),
    sessionEndedMessage: () => en.report.refusals.sessionEnded,
    tracedCalls: () => calls.filter(({ traced }) => traced),
    originsCalled: () => [...new Set(calls.map(({ origin }) => origin))],
    entryPointOrigin: () => new URL(LOCAL_ENTRY_POINT_URL).origin,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
