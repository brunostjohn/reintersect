import type { ChatFollowUp, FollowUpSource } from "./followUps";
import { SNOOZE_LATER_TODAY, SNOOZE_MORNING_HOUR, snoozeUntil } from "@reintersect/effect/schema";
import { Array, Duration, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  followUpKindFor,
  followUpMarkerLabel,
  followUpPresets,
  followUpsByMessage,
  followUpWhen,
  isJoinedCircleMember,
} from "./followUps";

const NOW = Date.parse("2026-10-09T12:00:00.000Z");
const TIME_ZONE = "Europe/Dublin";

const source = (overrides: Partial<FollowUpSource>): FollowUpSource => ({
  id: "fu-1",
  kind: "noReplyBy",
  dueAt: NOW + 60_000,
  status: "pending",
  dmMessageId: "dm-1",
  chatMessageId: null,
  teamId: null,
  ...overrides,
});

describe("followUpPresets", () => {
  const presets = followUpPresets({ now: NOW, timeZone: TIME_ZONE });

  it("offers the three snooze presets that have a time, in Activity's order", () => {
    expect(Array.map(presets, ({ preset }) => preset)).toStrictEqual([
      "laterToday",
      "tomorrow",
      "nextWeek",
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

describe("followUpsByMessage", () => {
  it("keys pending reminders by their DM message", () => {
    const lookup = followUpsByMessage({
      rows: [source({}), source({ id: "fu-2", dmMessageId: "dm-2", kind: "remindMe" })],
      key: "dmMessageId",
    });

    expect(lookup.get("dm-1")).toStrictEqual({
      id: "fu-1",
      messageId: "dm-1",
      kind: "noReplyBy",
      dueAt: NOW + 60_000,
    });
    expect(lookup.get("dm-2")?.kind).toBe("remindMe");
  });

  it("leaves out a reminder that already fired", () => {
    const lookup = followUpsByMessage({
      rows: [source({ status: "fired" })],
      key: "dmMessageId",
    });

    expect(lookup.size).toBe(0);
  });

  it("keeps only the circle's own reminders in circle chat", () => {
    const lookup = followUpsByMessage({
      rows: [
        source({ id: "fu-1", dmMessageId: null, chatMessageId: "comment-1", teamId: "team-1" }),
        source({ id: "fu-2", dmMessageId: null, chatMessageId: "comment-2", teamId: "team-2" }),
        source({ id: "fu-3" }),
      ],
      key: "chatMessageId",
      teamId: "team-1",
    });

    expect([...lookup.keys()]).toStrictEqual(["comment-1"]);
  });
});

describe("followUpKindFor", () => {
  it("waits for a reply on your own message and reminds you about anyone else's", () => {
    expect(followUpKindFor({ ownMessage: true, noteToSelf: false })).toBe("noReplyBy");
    expect(followUpKindFor({ ownMessage: false, noteToSelf: false })).toBe("remindMe");
  });

  it("only reminds you in a note to yourself, which never gets a reply", () => {
    expect(followUpKindFor({ ownMessage: true, noteToSelf: true })).toBe("remindMe");
  });
});

describe("isJoinedCircleMember", () => {
  it("offers reminders to someone who has joined the circle", () => {
    expect(isJoinedCircleMember({ disabled: false, joinedAt: NOW })).toBe(true);
  });

  it("holds them back from someone peeking, removed, or not in the circle at all", () => {
    expect(isJoinedCircleMember({ disabled: false, joinedAt: null })).toBe(false);
    expect(isJoinedCircleMember({ disabled: true, joinedAt: NOW })).toBe(false);
    expect(isJoinedCircleMember(undefined)).toBe(false);
    expect(isJoinedCircleMember(null)).toBe(false);
  });
});

describe("follow-up marker copy", () => {
  const local = (date: number, hour: number, minute = 0) =>
    new Date(2026, 9, date, hour, minute).getTime();
  const now = local(9, 12);

  it("says today, tomorrow or the day with the time", () => {
    expect(followUpWhen({ at: local(9, 15), now })).toMatch(/^today at 3:00\sPM$/u);
    expect(followUpWhen({ at: local(10, 9), now })).toMatch(/^tomorrow at 9:00\sAM$/u);
    expect(followUpWhen({ at: local(12, 9), now })).toMatch(/^Monday at 9:00\sAM$/u);
    expect(followUpWhen({ at: local(24, 9), now })).toMatch(/^Oct 24 at 9:00\sAM$/u);
  });

  it("reads differently for waiting on a reply and for a plain reminder", () => {
    const followUp = (kind: ChatFollowUp["kind"]): ChatFollowUp => ({
      id: "fu-1",
      messageId: "dm-1",
      kind,
      dueAt: local(10, 9),
    });

    expect(followUpMarkerLabel(followUp("noReplyBy"), now)).toMatch(
      /^Reminder if no reply by tomorrow at 9:00\sAM$/u,
    );
    expect(followUpMarkerLabel(followUp("remindMe"), now)).toMatch(
      /^Reminder tomorrow at 9:00\sAM$/u,
    );
  });
});
