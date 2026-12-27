import { mount, type VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import App from "../src/App.vue";
import { i18n } from "../src/i18n.ts";

type EntryPoint = Readonly<
  | { answersAfterSeconds: number }
  | { failsWith: number }
  | { cannotBeReached: true }
  | { neverAnswers: true }
>;

export type Moment = Readonly<{ status: string; progress: string | undefined }>;

const NEVER = Number.POSITIVE_INFINITY;

const answerAfter = ({
  seconds,
  signal,
  answer,
}: Readonly<{
  seconds: number;
  signal: AbortSignal | undefined;
  answer: () => Response;
}>) =>
  new Promise<Response>((resolve, reject) => {
    const answered = Number.isFinite(seconds)
      ? setTimeout(() => resolve(answer()), seconds * 1000)
      : undefined;
    signal?.addEventListener("abort", () => {
      clearTimeout(answered);
      reject(new DOMException("The call was given up.", "AbortError"));
    });
  });

const fakeEntryPoint =
  (behaviours: Array<EntryPoint>) => (_input: URL, init?: RequestInit) => {
    const behaviour = behaviours.shift() ?? { answersAfterSeconds: 0 };
    const signal = init?.signal ?? undefined;
    if ("cannotBeReached" in behaviour)
      return Promise.reject(new TypeError("Failed to fetch"));
    if ("failsWith" in behaviour) {
      return answerAfter({
        seconds: 0,
        signal,
        answer: () => new Response(null, { status: behaviour.failsWith }),
      });
    }
    const seconds =
      "neverAnswers" in behaviour ? NEVER : behaviour.answersAfterSeconds;
    return answerAfter({
      seconds,
      signal,
      answer: () => new Response(JSON.stringify({ data: [] })),
    });
  };

const readProgress = (app: VueWrapper): string | undefined => {
  const bar = app.find('[role="progressbar"]');
  if (!bar.exists()) return undefined;
  return bar.attributes("aria-valuenow") === undefined
    ? "indeterminate"
    : bar.attributes("aria-valuetext");
};

export const createSystemUnderTest = () => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "performance",
    ],
  });
  const behaviours: Array<EntryPoint> = [];
  vi.stubGlobal("fetch", vi.fn(fakeEntryPoint(behaviours)));
  let app: VueWrapper | undefined;

  const opened = (): VueWrapper => {
    if (!app) throw new Error("Open the app first.");
    return app;
  };

  const readMoment = (): Moment => ({
    status: opened().get('[role="status"]').text(),
    progress: readProgress(opened()),
  });

  const open = async () => {
    app = mount(App, { global: { plugins: [i18n] } });
    await vi.advanceTimersByTimeAsync(0);
  };

  return {
    givenTheEntryPoint: (...next: Array<EntryPoint>) => {
      behaviours.push(...next);
    },
    givenTheAppOpened: open,
    openTheAppAndWatchFor: async (
      seconds: number,
    ): Promise<ReadonlyArray<Moment>> => {
      await open();
      const moments = [readMoment()];
      for (let second = 1; second <= seconds; second += 1) {
        await vi.advanceTimersByTimeAsync(1000);
        moments.push(readMoment());
      }
      return moments;
    },
    retryAndWait: async () => {
      await opened().get("button").trigger("click");
      await vi.advanceTimersByTimeAsync(1000);
    },
    readMoment,
    canRetry: () => opened().find("button").exists(),
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
