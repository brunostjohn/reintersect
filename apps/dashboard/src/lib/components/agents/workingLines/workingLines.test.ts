import type { WorkingLine } from "$lib/components/agents/workingLines";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKING_LINE,
  pickWorkingLine,
  shippedAt,
} from "$lib/components/agents/workingLines";
import { WORKING_LINES } from "$lib/components/agents/workingLines/workingLineCatalogue";

const SHIPPED_AT = Date.parse("2026-09-01");
const COMBINED_ID_COUNT = 5000;

const messageIds = (count: number) =>
  Array.from(
    { length: count },
    (_, index) => `cm${(index * 2_654_435_761) % 1_000_003}xk9q${index}`,
  );

const combinedMessageIds = () => {
  const third = Math.floor(COMBINED_ID_COUNT / 3);

  return [
    ...messageIds(third),
    ...Array.from({ length: third }, (_, index) => `message-${index}`),
    ...Array.from(
      { length: COMBINED_ID_COUNT - 2 * third },
      (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    ),
  ];
};

const FIXTURE_LINES = shippedAt(0, [
  ["alpha", "Alpha-ing", "Alpha-ed"],
  ["bravo", "Bravo-ing", "Bravo-ed"],
  ["charlie", "Charlie-ing", "Charlie-ed"],
  ["delta", "Delta-ing", "Delta-ed"],
  ["echo", "Echo-ing", "Echo-ed"],
]);

const laterLine: WorkingLine = {
  key: "grinding",
  since: SHIPPED_AT,
  active: "Grinding",
  done: "Grinded",
};

const keyFor = (messageId: string, lines: WorkingLine[], createdAt?: number) =>
  pickWorkingLine({ lines, messageId, createdAt }).key;

const countsByKey = (ids: string[], lines: WorkingLine[]) => {
  const counts = new Map(lines.map(({ key }) => [key, 0]));

  for (const messageId of ids) {
    const key = keyFor(messageId, lines);

    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return counts;
};

describe("pickWorkingLine", () => {
  it("keeps every existing assignment when a later line is added", () => {
    const grown = [...FIXTURE_LINES, laterLine];
    const createdAt = SHIPPED_AT - 1;

    for (const messageId of messageIds(1000)) {
      expect(keyFor(messageId, grown, createdAt)).toBe(keyFor(messageId, FIXTURE_LINES, createdAt));
    }
  });

  it("offers the later line only to messages written after it shipped", () => {
    const grown = [...FIXTURE_LINES, laterLine];
    const ids = messageIds(1000);

    expect(ids.some((messageId) => keyFor(messageId, grown, SHIPPED_AT) === laterLine.key)).toBe(
      true,
    );
    expect(
      ids.some((messageId) => keyFor(messageId, grown, SHIPPED_AT - 1) === laterLine.key),
    ).toBe(false);
  });

  it("treats a message with no recorded creation time as eligible for every line", () => {
    const grown = [...FIXTURE_LINES, laterLine];

    expect(messageIds(1000).some((messageId) => keyFor(messageId, grown) === laterLine.key)).toBe(
      true,
    );
  });

  it("ignores the order of the array, because it ranks by key and not by index", () => {
    const reversed = [...FIXTURE_LINES].reverse();

    for (const messageId of messageIds(500)) {
      expect(keyFor(messageId, reversed)).toBe(keyFor(messageId, FIXTURE_LINES));
    }
  });

  it("returns the same line every time it is asked about one message", () => {
    const messageId = "cmf3q8x2p0000abcd1234wxyz";
    const picked = pickWorkingLine({ lines: WORKING_LINES, messageId });

    expect(pickWorkingLine({ lines: WORKING_LINES, messageId })).toEqual(picked);
    expect(WORKING_LINES).toContain(picked);
  });

  it("falls back to the default when no line is eligible yet", () => {
    expect(pickWorkingLine({ lines: [laterLine], messageId: "abc", createdAt: 0 })).toEqual(
      DEFAULT_WORKING_LINE,
    );
  });

  it("moves no more than one line's worth of messages when a line is added", () => {
    const grown = [...FIXTURE_LINES, { ...laterLine, since: 0 }];
    const ids = messageIds(2000);
    const movedOnto = ids.filter(
      (messageId) => keyFor(messageId, grown) !== keyFor(messageId, FIXTURE_LINES),
    );
    const expectedMoved = ids.length / (FIXTURE_LINES.length + 2);

    expect(movedOnto.length).toBeLessThan(expectedMoved + 5 * Math.sqrt(expectedMoved));
    expect(movedOnto.every((messageId) => keyFor(messageId, grown) === laterLine.key)).toBe(true);
  });
});

describe("WORKING_LINES", () => {
  it("leads with the default line and gives every line a unique key", () => {
    const keys = WORKING_LINES.map(({ key }) => key);

    expect(WORKING_LINES[0]).toEqual(DEFAULT_WORKING_LINE);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("spreads messages evenly across every line, whatever shape the ids take", () => {
    const ids = combinedMessageIds();
    const expected = ids.length / WORKING_LINES.length;
    const chiSquare = [...countsByKey(ids, WORKING_LINES).values()].reduce(
      (total, count) => total + (count - expected) ** 2 / expected,
      0,
    );
    const degreesOfFreedom = WORKING_LINES.length - 1;

    expect(expected).toBeGreaterThan(5);
    expect(chiSquare).toBeLessThan(degreesOfFreedom + 5 * Math.sqrt(2 * degreesOfFreedom));
  });
});
