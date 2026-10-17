/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatFollowUp } from "@/components/chat/model/followUps";
import { SNOOZE_LATER_TODAY, SNOOZE_MORNING_HOUR, snoozeUntil } from "@reintersect/effect/schema";
import { Array, Duration, Option } from "effect";
import { clockTime } from "@/lib/calendarTime";
import {
  followUpMarkerLabel,
  followUpPresets,
  followUpWhen,
  followUpWhenPresets,
} from "./followUpTime";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/activityHome"),
);

const NOW = Date.parse("2026-10-09T12:00:00.000Z");
const TIME_ZONE = "Europe/Dublin";

describe("followUpPresets", () => {
  const presets = followUpPresets({ now: NOW, timeZone: TIME_ZONE });

  it("offers the three snooze presets that have a time, in Activity's order", () => {
    expect(Array.map(presets, ({ preset }) => preset)).toStrictEqual([
      "laterToday",
      "tomorrow",
      "nextWeek",
    ]);
  });

  it("labels them with Activity's snooze copy", () => {
    expect(Array.map(presets, ({ label }) => label())).toStrictEqual([
      "Later today",
      "Tomorrow morning",
      "Next week",
    ]);
  });

  it("uses the same times as Activity's Snooze", () => {
    expect(Array.map(presets, ({ dueAt }) => dueAt)).toStrictEqual(
      Array.map(presets, ({ preset }) =>
        Option.getOrNull(snoozeUntil({ preset, now: NOW, timeZone: TIME_ZONE })),
      ),
    );
  });

  it("lands later today three hours on and the others at nine in the morning there", () => {
    const [later, tomorrow, nextWeek] = presets;
    const hourIn = (at: number) =>
      Number(
        new Intl.DateTimeFormat("en-GB", {
          hour: "numeric",
          hourCycle: "h23",
          timeZone: TIME_ZONE,
        }).format(at),
      );

    expect(later?.dueAt).toBe(NOW + Duration.toMillis(SNOOZE_LATER_TODAY));
    expect(hourIn(tomorrow?.dueAt ?? 0)).toBe(SNOOZE_MORNING_HOUR);
    expect(hourIn(nextWeek?.dueAt ?? 0)).toBe(SNOOZE_MORNING_HOUR);
    expect(
      new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: TIME_ZONE }).format(
        nextWeek?.dueAt ?? 0,
      ),
    ).toBe("Monday");
  });

  it("puts every preset in the future", () => {
    expect(Array.every(presets, ({ dueAt }) => dueAt > NOW)).toBe(true);
  });
});

describe("followUpWhenPresets", () => {
  it("feeds the When sheet the same presets, timed from the moment you pick", () => {
    const presets = followUpWhenPresets({ now: NOW, timeZone: TIME_ZONE });
    const later = NOW + Duration.toMillis(Duration.hours(1));

    expect(Array.map(presets, ({ key, label }) => [key, label])).toStrictEqual([
      ["laterToday", "Later today"],
      ["tomorrow", "Tomorrow morning"],
      ["nextWeek", "Next week"],
    ]);
    expect(presets[0]?.until?.(later)).toBe(later + Duration.toMillis(SNOOZE_LATER_TODAY));
    expect(presets[1]?.until?.(later)).toBe(
      Option.getOrNull(snoozeUntil({ preset: "tomorrow", now: later, timeZone: TIME_ZONE })),
    );
  });
});

describe("follow-up marker copy", () => {
  const local = (date: number, hour: number, minute = 0) =>
    new Date(2026, 9, date, hour, minute).getTime();
  const now = local(9, 12);

  it("says today, tomorrow or the day with the device's clock time", () => {
    expect(followUpWhen({ at: local(9, 15), now })).toBe(`today at ${clockTime(local(9, 15))}`);
    expect(followUpWhen({ at: local(10, 9), now })).toBe(`tomorrow at ${clockTime(local(10, 9))}`);
    expect(followUpWhen({ at: local(12, 9), now })).toBe(`Monday at ${clockTime(local(12, 9))}`);
    expect(followUpWhen({ at: local(24, 9), now })).toBe(`Oct 24 at ${clockTime(local(24, 9))}`);
  });

  it("reads differently for waiting on a reply and for a plain reminder", () => {
    const followUp = (kind: ChatFollowUp["kind"]): ChatFollowUp => ({
      id: "fu-1",
      messageId: "dm-1",
      kind,
      dueAt: local(10, 9),
    });
    const when = `tomorrow at ${clockTime(local(10, 9))}`;

    expect(followUpMarkerLabel(followUp("noReplyBy"), now)).toBe(`Reminder if no reply by ${when}`);
    expect(followUpMarkerLabel(followUp("remindMe"), now)).toBe(`Reminder ${when}`);
  });
});
