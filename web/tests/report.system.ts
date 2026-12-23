import { mount, type VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import en from "../src/locales/en.json" with { type: "json" };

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

export const createSystemUnderTest = () => {
  vi.useFakeTimers();
  const secondsToAnswerReports: Array<number> = [];
  let reportStatus = 201;
  const fakeEntryPoint = (input: URL) => {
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

  return {
    givenReportsAnsweredAfter: (...seconds: ReadonlyArray<number>) => {
      secondsToAnswerReports.push(...seconds);
    },
    givenTheDemoSessionEnded: () => {
      reportStatus = 401;
    },
    givenTheOperatorActing: async () => {
      vi.resetModules();
      const [{ default: App }, { i18n }] = await Promise.all([
        import("../src/App.vue"),
        import("../src/i18n.ts"),
      ]);
      app = mount(App, { global: { plugins: [i18n] } });
      await vi.advanceTimersByTimeAsync(0);
      await opened()
        .findAll("li button")
        .find((button) => button.text().startsWith(OPERATOR.name))
        ?.trigger("click");
      await vi.advanceTimersByTimeAsync(0);
    },
    writeReport,
    sendWithADoubleTap: async (title: string) => {
      await writeReport(title);
      await send();
      await send();
    },
    send: async () => {
      await send();
      await vi.runAllTimersAsync();
    },
    waitSeconds: (seconds: number) =>
      vi.advanceTimersByTimeAsync(seconds * 1000),
    titleTyped: () => titleInput().element.value,
    sending: () => opened().get(".report__sending").text(),
    recordedMessage: (title: string) =>
      en.report.recorded.replace("{title}", title),
    sessionEndedMessage: () => en.report.refusals.sessionEnded,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
