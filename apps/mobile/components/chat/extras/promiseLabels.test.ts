/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatPromise } from "@/components/chat/model/promises";
import {
  isPromiseOverdue,
  isPromisePastDue,
  promiseDueLabel,
  promiseLabel,
  promiseMachineLabel,
  promiseRemovalReason,
} from "./promiseLabels";
import { calendarDayLabel, reintersectClosedSince, relativeDay } from "./relativeDays";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/database/src/circleAgent"),
);

const NOW = new Date(2026, 9, 9, 12, 0).getTime();
const HOUR = 3_600_000;

const day = (date: number, hour = 9) => new Date(2026, 9, date, hour, 0).getTime();

const promise = (overrides: Partial<ChatPromise>): ChatPromise => ({
  id: "promise-1",
  messageId: "dm-1",
  text: "Send the contract",
  dueAt: null,
  ownerName: "Kai",
  own: false,
  state: "open",
  machine: null,
  canReopen: false,
  probable: false,
  ...overrides,
});

describe("promiseMachineLabel", () => {
  const moved = (fromDueAt: number | null) =>
    ({ kind: "moved", at: NOW - HOUR, cited: null, fromDueAt }) as const;

  it("says what date a promise was moved from", () => {
    expect(promiseMachineLabel({ change: moved(day(12)), dueAt: day(14), now: NOW })).toBe(
      "Reintersect moved this from Monday",
    );
    expect(promiseMachineLabel({ change: moved(day(24)), dueAt: day(28), now: NOW })).toBe(
      "Reintersect moved this from Oct 24",
    );
  });

  it("says a date was added when there was none before", () => {
    expect(promiseMachineLabel({ change: moved(null), dueAt: day(14), now: NOW })).toBe(
      "Reintersect added the date",
    );
  });

  it("says the date came off and what it was", () => {
    expect(promiseMachineLabel({ change: moved(day(12)), dueAt: null, now: NOW })).toBe(
      "Reintersect removed the Monday date",
    );
  });
});

describe("promiseRemovalReason", () => {
  it.each([
    { reason: "joke", text: "It read as a joke." },
    { reason: "conditional", text: "It depended on something that didn't happen." },
    { reason: "noise", text: "It read as a passing remark." },
    { reason: null, text: "It didn't read as a promise." },
  ] as const)("explains $reason", ({ reason, text }) => {
    expect(promiseRemovalReason(reason)).toBe(text);
  });
});

describe("reintersectClosedSince", () => {
  it("goes back seven days from the start of the local day", () => {
    expect(reintersectClosedSince(NOW)).toBe(new Date(2026, 9, 9).getTime() - 7 * 24 * HOUR);
  });

  it("stays the same all day, so the query keeps one argument", () => {
    expect(reintersectClosedSince(NOW + 5 * HOUR)).toBe(reintersectClosedSince(NOW));
    expect(reintersectClosedSince(NOW - 11 * HOUR)).toBe(reintersectClosedSince(NOW));
  });
});

describe("relativeDay", () => {
  it("names today and tomorrow", () => {
    expect(relativeDay({ at: day(9, 18), now: NOW })).toStrictEqual({ kind: "today" });
    expect(relativeDay({ at: day(9, 1), now: NOW })).toStrictEqual({ kind: "today" });
    expect(relativeDay({ at: day(10), now: NOW })).toStrictEqual({ kind: "tomorrow" });
  });

  it("names the weekday within six days either side, yesterday included", () => {
    expect(relativeDay({ at: day(15), now: NOW })).toStrictEqual({
      kind: "day",
      label: "Thursday",
    });
    expect(relativeDay({ at: day(8), now: NOW })).toStrictEqual({ kind: "day", label: "Thursday" });
    expect(relativeDay({ at: day(3), now: NOW })).toStrictEqual({ kind: "day", label: "Saturday" });
  });

  it("gives the date beyond six days, with the year only when it differs", () => {
    expect(calendarDayLabel({ at: day(16), now: NOW })).toBe("Oct 16");
    expect(calendarDayLabel({ at: day(2), now: NOW })).toBe("Oct 2");
    expect(calendarDayLabel({ at: new Date(2027, 0, 5).getTime(), now: NOW })).toBe("Jan 5, 2027");
    expect(calendarDayLabel({ at: new Date(2025, 11, 20).getTime(), now: NOW })).toBe(
      "Dec 20, 2025",
    );
  });
});

describe("promiseDueLabel", () => {
  it.each([
    { name: "later today", dueAt: NOW + HOUR, label: "Due today" },
    { name: "tomorrow", dueAt: day(10), label: "Due tomorrow" },
    { name: "a weekday within six days", dueAt: day(15), label: "Due Thursday" },
    { name: "a date beyond six days", dueAt: day(16), label: "Due Oct 16" },
    {
      name: "a date in another year",
      dueAt: new Date(2027, 0, 5).getTime(),
      label: "Due Jan 5, 2027",
    },
    { name: "earlier today, by the clock", dueAt: NOW - HOUR, label: "Was due today" },
    { name: "yesterday, as its weekday", dueAt: day(8), label: "Was due Thursday" },
    { name: "six days ago", dueAt: day(3), label: "Was due Saturday" },
    { name: "more than six days ago", dueAt: day(2), label: "Was due Oct 2" },
    {
      name: "a past year",
      dueAt: new Date(2025, 11, 20).getTime(),
      label: "Was due Dec 20, 2025",
    },
  ])("reads $name", ({ dueAt, label }) => {
    expect(promiseDueLabel(dueAt, NOW)).toBe(label);
  });

  it("has nothing to say without a date", () => {
    expect(promiseDueLabel(null, NOW)).toBeNull();
  });

  it("turns over at the due time, not at midnight", () => {
    expect(promiseDueLabel(NOW + 1, NOW)).toBe("Due today");
    expect(promiseDueLabel(NOW, NOW)).toBe("Due today");
    expect(promiseDueLabel(NOW - 1, NOW)).toBe("Was due today");
  });

  it("goes by the calendar day for what is still ahead, and by the clock for what has passed", () => {
    const lateEvening = new Date(2026, 9, 9, 23, 50).getTime();
    const justAfterMidnight = new Date(2026, 9, 10, 0, 30).getTime();

    expect(promiseDueLabel(day(9, 23), NOW)).toBe("Due today");
    expect(promiseDueLabel(justAfterMidnight, lateEvening)).toBe("Due tomorrow");
    expect(promiseDueLabel(day(9, 9), NOW)).toBe("Was due today");
  });

  it("names the weekday for the coming week and the date after that", () => {
    expect(promiseDueLabel(day(12), NOW)).toBe("Due Monday");
    expect(promiseDueLabel(day(15), NOW)).toBe("Due Thursday");
    expect(promiseDueLabel(day(16), NOW)).toBe("Due Oct 16");
  });

  it("says when a promise is past its day", () => {
    expect(promiseDueLabel(day(8), NOW)).toBe("Was due Thursday");
    expect(promiseDueLabel(new Date(2026, 8, 1, 12).getTime(), NOW)).toBe("Was due Sep 1");
  });
});

describe("isPromisePastDue", () => {
  it("is past due once the due time has passed, and never without a date", () => {
    expect(isPromisePastDue(NOW - 1, NOW)).toBe(true);
    expect(isPromisePastDue(NOW, NOW)).toBe(false);
    expect(isPromisePastDue(NOW + HOUR, NOW)).toBe(false);
    expect(isPromisePastDue(null, NOW)).toBe(false);
  });
});

describe("promiseLabel", () => {
  it.each([
    { name: "yours with no date", promise: promise({ own: true }), label: "You promised" },
    { name: "theirs with no date", promise: promise({}), label: "Kai promised" },
    { name: "done", promise: promise({ own: true, state: "done" }), label: "Done" },
    { name: "dropped", promise: promise({ own: true, state: "dropped" }), label: "Dropped" },
    {
      name: "done, whatever its date",
      promise: promise({ own: true, dueAt: NOW - HOUR, state: "done" }),
      label: "Done",
    },
  ])("reads $name", ({ promise: chip, label }) => {
    expect(promiseLabel(chip, NOW)).toBe(label);
  });

  it.each([
    { name: "later today", dueAt: NOW + HOUR, own: "You, due today", other: "Kai, due today" },
    { name: "tomorrow", dueAt: day(10), own: "You, due tomorrow", other: "Kai, due tomorrow" },
    { name: "a weekday", dueAt: day(12), own: "You, due Monday", other: "Kai, due Monday" },
    { name: "a date", dueAt: day(24), own: "You, due Oct 24", other: "Kai, due Oct 24" },
    {
      name: "earlier today",
      dueAt: NOW - HOUR,
      own: "You, was due today",
      other: "Kai, was due today",
    },
    {
      name: "a past weekday",
      dueAt: day(6),
      own: "You, was due Tuesday",
      other: "Kai, was due Tuesday",
    },
    { name: "a past date", dueAt: day(1), own: "You, was due Oct 1", other: "Kai, was due Oct 1" },
  ])("puts the owner in front of the shared wording for $name", ({ dueAt, own, other }) => {
    const phrase = promiseDueLabel(dueAt, NOW) ?? "";
    const lowered = `${phrase.charAt(0).toLowerCase()}${phrase.slice(1)}`;

    expect(promiseLabel(promise({ own: true, dueAt }), NOW)).toBe(own);
    expect(promiseLabel(promise({ dueAt }), NOW)).toBe(other);
    expect(own).toBe(`You, ${lowered}`);
    expect(other).toBe(`Kai, ${lowered}`);
  });

  it.each([
    { name: "yours with no date", own: true, dueAt: null, label: "You probably promised" },
    { name: "theirs with no date", own: false, dueAt: null, label: "Kai probably promised" },
    { name: "yours tomorrow", own: true, dueAt: day(10), label: "Probably you, due tomorrow" },
    { name: "theirs past due", own: false, dueAt: day(6), label: "Probably Kai, was due Tuesday" },
  ])("marks a promise from a guessed voice as probable, $name", ({ own, dueAt, label }) => {
    expect(promiseLabel(promise({ own, dueAt, probable: true }), NOW)).toBe(label);
  });
});

describe("isPromiseOverdue", () => {
  it("is overdue only while open and past its date", () => {
    expect(isPromiseOverdue(promise({ dueAt: NOW - HOUR }), NOW)).toBe(true);
    expect(isPromiseOverdue(promise({ dueAt: NOW + HOUR }), NOW)).toBe(false);
    expect(isPromiseOverdue(promise({ dueAt: null }), NOW)).toBe(false);
    expect(isPromiseOverdue(promise({ dueAt: NOW - HOUR, state: "done" }), NOW)).toBe(false);
  });
});
