import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { attachmentTimestamp, pastedTextFileName, screenshotFileName } from "./attachmentNames";

const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$/;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 8, 3, 14, 5, 9));
});

afterEach(() => {
  vi.useRealTimers();
});

test("stamps local time in a shape every file system accepts", () => {
  const stamp = attachmentTimestamp();

  expect(stamp).toBe("2026-09-03 14-05-09");
  expect(stamp).toMatch(TIMESTAMP_PATTERN);
  expect(stamp).not.toContain(":");
});

test("names pasted text and screenshots from the same stamp", () => {
  expect(pastedTextFileName()).toBe("Pasted text 2026-09-03 14-05-09.txt");
  expect(screenshotFileName()).toBe("Screenshot 2026-09-03 14-05-09.png");
  expect(pastedTextFileName()).not.toContain(":");
  expect(screenshotFileName()).not.toContain(":");
});
