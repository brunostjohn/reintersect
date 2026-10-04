import type { ImportWindow } from "@reintersect/chat-import";

const DAY_MS = 86_400_000;

export const tsToMs = (ts: string) => {
  const [seconds = "0", fraction = ""] = ts.split(".");

  return Number(seconds) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
};

export const dayFileMayOverlap = (date: string, window: ImportWindow) => {
  const startMs = Date.parse(`${date}T00:00:00Z`);

  return startMs - DAY_MS < window.endMs && startMs + 2 * DAY_MS > window.startMs;
};
