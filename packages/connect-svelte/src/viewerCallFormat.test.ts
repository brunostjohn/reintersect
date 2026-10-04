import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import {
  callDurationLabel,
  callLengthLabel,
  callMovedLabel,
  callScheduleLabel,
} from "./viewerCallFormat";

const LOCAL_TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const localIso = (day: number, hour: number) => new Date(2026, 9, day, hour, 30).toISOString();

const NOW_MS = new Date(2026, 9, 1, 9, 0).getTime();

const thirtyMinutes = m.calls_format_duration_minutes({ minutes: 30 });

describe("callDurationLabel", () => {
  it.each([
    [45, m.calls_format_duration_minutes({ minutes: 45 })],
    [60, m.calls_format_duration_hours({ hours: 1 })],
    [90, m.calls_format_duration_hours_minutes({ hours: 1, minutes: 30 })],
  ])("labels %i minutes like the dashboard card", (minutes, label) => {
    expect(callDurationLabel(minutes)).toBe(label);
  });
});

describe("callLengthLabel", () => {
  it("rounds to whole minutes and calls anything shorter under a minute", () => {
    expect(callLengthLabel(59)).toBe(m.calls_format_length_under_a_minute());
    expect(callLengthLabel(2530)).toBe(m.calls_format_duration_minutes({ minutes: 42 }));
  });
});

describe("callScheduleLabel", () => {
  it("prints a UTC date before hydration so the server and the first frame agree", () => {
    expect(
      callScheduleLabel({
        scheduledFor: "2026-10-08T23:30:00.000Z",
        durationMinutes: null,
        nowMs: null,
      }),
    ).toBe(`Oct 8, 2026 · ${thirtyMinutes}`);
  });

  it.each([
    ["today", 1, (time: string) => m.calls_format_scheduled_today({ time })],
    ["tomorrow", 2, (time: string) => m.calls_format_scheduled_tomorrow({ time })],
  ])("says %s in the reader's time zone after hydration", (_label, day, expected) => {
    const scheduledFor = localIso(day, 15);

    expect(callScheduleLabel({ scheduledFor, durationMinutes: 30, nowMs: NOW_MS })).toBe(
      `${expected(LOCAL_TIME.format(Date.parse(scheduledFor)))} · ${thirtyMinutes}`,
    );
  });

  it("names the weekday within the week and the date beyond it", () => {
    const weekday = callScheduleLabel({
      scheduledFor: localIso(5, 10),
      durationMinutes: 30,
      nowMs: NOW_MS,
    });
    const later = callScheduleLabel({
      scheduledFor: localIso(20, 10),
      durationMinutes: 30,
      nowMs: NOW_MS,
    });

    expect(weekday).toContain(
      new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(2026, 9, 5)),
    );
    expect(later).toContain(
      new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(
        new Date(2026, 9, 20),
      ),
    );
  });
});

describe("callMovedLabel", () => {
  it("keeps the stable UTC date until hydration", () => {
    expect(callMovedLabel("2026-10-08T16:00:00.000Z", false)).toBe("Oct 8, 2026");
  });
});
