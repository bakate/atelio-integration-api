import type { VueWrapper } from "@vue/test-utils";
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import { LOCAL_ENTRY_POINT_URL } from "../src/local.ts";
import en from "../src/locales/en.json" with { type: "json" };
import type { QueuedReport } from "../src/report/send-queue.ts";
import {
  json,
  notAnsweredYet,
  OPERATOR,
  stubV2As,
  toastsShown,
} from "./app-as-member.ts";
import { FAKED_TIMERS, nextTurns } from "./indexed-db.ts";

// A faked timeout of 0 set while timers advance waits 1 ms, which turns of the loop never reach.
const answerAfter = (seconds: number, answer: () => Response) =>
  seconds === 0
    ? Promise.resolve(answer())
    : new Promise<Response>((resolve) =>
        setTimeout(() => resolve(answer()), seconds * 1000),
      );

export const createSystemUnderTest = () => {
  vi.useFakeTimers({ toFake: [...FAKED_TIMERS] });
  vi.stubGlobal("indexedDB", new IDBFactory());
  const secondsToAnswerReports: Array<number> = [];
  const secondsOfEachReportSent: Array<number> = [];
  let reportStatus = 201;
  let networkCut = false;
  let linesListed = true;
  const v2 = stubV2As(OPERATOR, (input) => {
    switch (input.pathname) {
      case "/v2/lines":
        return linesListed
          ? Promise.resolve(json({ data: [{ node_id: 5, name: "Line 1" }] }))
          : notAnsweredYet();
      case "/v2/tickets":
        secondsOfEachReportSent.push(performance.now() / 1000);
        if (networkCut) return Promise.reject(new TypeError("Failed to fetch"));
        return answerAfter(secondsToAnswerReports.shift() ?? 0, () =>
          json({ id: 1 }, reportStatus),
        );
      default:
        return Promise.resolve(json({}));
    }
  });
  const calls = () =>
    v2.calls().map(({ url, headers }) => ({
      origin: url.origin,
      traced: headers.has("traceparent"),
    }));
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
    app = await v2.openTheApp(nextTurns);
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
    givenV2HasNotListedTheLinesYet: () => {
      linesListed = false;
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
    skeletonLineField: () => opened().findAll('[data-shape="line"]').length,
    loadingAnnounced: () =>
      opened()
        .get('[aria-labelledby="report-heading"] [data-loading-sentence]')
        .text(),
    listingLines: () => en.report.listingLines,
    titleTyped: () => titleInput().element.value,
    notice: () => opened().get(".report__sending").text(),
    toasts: () => toastsShown(opened()),
    problems: () =>
      opened()
        .findAll('[role="alert"] li')
        .map((problem) => problem.text()),
    noTitleMessage: () => en.report.problems.noTitle,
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
    tracedCalls: () => calls().filter(({ traced }) => traced),
    originsCalled: () => [...new Set(calls().map(({ origin }) => origin))],
    entryPointOrigin: () => new URL(LOCAL_ENTRY_POINT_URL).origin,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
