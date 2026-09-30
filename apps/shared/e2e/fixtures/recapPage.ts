import type { Page } from "@playwright/test";

const TRANSCRIPT_OR_CHAT_PATH = /\/call-recap\/[^/]+\/(?:segments|chat)(?:\/|$)/u;

export const recapOpened = (page: Page) =>
  page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      /\/call-recap\/[^/]+\/open$/u.test(new URL(request.url()).pathname),
  );

export const transcriptOrChatRequests = (page: Page) => {
  const requested: string[] = [];

  page.on("request", (request) => {
    if (TRANSCRIPT_OR_CHAT_PATH.test(new URL(request.url()).pathname)) {
      requested.push(request.url());
    }
  });

  return requested;
};

export const layoutShiftScore = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const shifts: number[] = [];
        const record = (entries: PerformanceEntryList) => {
          shifts.push(
            ...entries.flatMap((entry) =>
              "value" in entry &&
              typeof entry.value === "number" &&
              !("hadRecentInput" in entry && entry.hadRecentInput === true)
                ? [entry.value]
                : [],
            ),
          );
        };
        const observer = new PerformanceObserver((list) => record(list.getEntries()));

        observer.observe({ type: "layout-shift", buffered: true });
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            record(observer.takeRecords());
            observer.disconnect();
            resolve(shifts.reduce((total, shift) => total + shift, 0));
          }),
        );
      }),
  );
