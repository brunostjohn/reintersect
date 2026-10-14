import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import {
  chatActivityLabel,
  chatDayKey,
  chatDayLabel,
  chatTimeLabel,
  chatTimeTitle,
  sameChatDay,
} from "./viewerChatTime";

const NOON = new Date(2026, 8, 26, 12, 0);

const EVENING = new Date(2026, 8, 26, 18, 30);

const NEXT_MORNING = new Date(2026, 8, 27, 9, 0);

describe("chat days before the reader's zone applies", () => {
  it("splits days at midnight UTC", () => {
    expect(chatDayKey("2026-09-26T23:59:00.000Z", false)).toBe("2026-09-26");
    expect(sameChatDay("2026-09-26T00:01:00.000Z", "2026-09-26T23:59:00.000Z", false)).toBe(true);
    expect(sameChatDay("2026-09-26T23:59:00.000Z", "2026-09-27T00:01:00.000Z", false)).toBe(false);
  });

  it("names the UTC day in one fixed locale, never today or yesterday", () => {
    expect(chatDayLabel({ at: "2026-09-26T09:12:00.000Z", now: null })).toBe(
      "Saturday, September 26, 2026",
    );
  });

  it("prints the UTC date for a message and gives it no hover title", () => {
    expect(chatTimeLabel("2026-09-26T09:12:00.000Z", false)).toBe("Sep 26, 2026");
    expect(chatTimeTitle("2026-09-26T09:12:00.000Z", false)).toBeUndefined();
    expect(chatActivityLabel({ at: "2026-09-26T09:12:00.000Z", now: null })).toBe("Sep 26, 2026");
  });
});

describe("chat days in the reader's zone", () => {
  it("splits days at the reader's midnight", () => {
    expect(sameChatDay(NOON.toISOString(), EVENING.toISOString(), true)).toBe(true);
    expect(sameChatDay(EVENING.toISOString(), NEXT_MORNING.toISOString(), true)).toBe(false);
  });

  it("names today and yesterday, then the weekday and date", () => {
    expect(chatDayLabel({ at: NOON.toISOString(), now: EVENING.getTime() })).toBe(
      m.connect_viewer_chat_day_today(),
    );
    expect(chatDayLabel({ at: NOON.toISOString(), now: NEXT_MORNING.getTime() })).toBe(
      m.connect_viewer_chat_day_yesterday(),
    );
    expect(
      chatDayLabel({ at: new Date(2026, 8, 20, 12).toISOString(), now: EVENING.getTime() }),
    ).not.toMatch(/2026/u);
  });

  it("adds the year to a day from another year", () => {
    expect(
      chatDayLabel({ at: new Date(2025, 2, 14, 12).toISOString(), now: EVENING.getTime() }),
    ).toMatch(/2025/u);
  });

  it("prints a 12-hour time of day for a message, with the full moment on hover", () => {
    expect(chatTimeLabel(NOON.toISOString(), true)).toMatch(/^12:00\sPM$/u);
    expect(chatTimeLabel(EVENING.toISOString(), true)).toMatch(/^6:30\sPM$/u);
    expect(chatTimeLabel(NEXT_MORNING.toISOString(), true)).toMatch(/^9:00\sAM$/u);
    expect(chatTimeTitle(NOON.toISOString(), true)).toMatch(/2026/u);
  });

  it("prints last activity as a 12-hour time today and as a date before that", () => {
    expect(chatActivityLabel({ at: NOON.toISOString(), now: EVENING.getTime() })).toMatch(
      /^12:00\sPM$/u,
    );
    expect(chatActivityLabel({ at: NOON.toISOString(), now: NEXT_MORNING.getTime() })).not.toMatch(
      /12:00/u,
    );
  });
});
