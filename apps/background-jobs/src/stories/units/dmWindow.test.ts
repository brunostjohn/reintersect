import type { DmWindowMessage } from "./dmWindow.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Duration } from "effect";
import {
  DM_WINDOW_GAP,
  DM_WINDOW_MAX_MESSAGES,
  DM_WINDOW_MAX_SPAN,
  nonGreetingWordCount,
  sessionizeDmMessages,
  sessionMessagesFrom,
} from "./dmWindow.ts";

const START = Date.parse("2026-10-01T09:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const GAP = Duration.toMillis(DM_WINDOW_GAP);

const messageAt = (index: number, atMs: number): DmWindowMessage => ({
  id: `m${String(index).padStart(3, "0")}`,
  authorId: index % 2 === 0 ? "alice" : "bob",
  atMs,
  text: "Shall we move the pricing review to Thursday?",
});

const windowShape = (messages: ReadonlyArray<DmWindowMessage>) =>
  Array.map(sessionizeDmMessages(messages), (window) => ({
    firstMessageId: window.firstMessageId,
    size: window.messages.length,
  }));

describe("sessionizeDmMessages", () => {
  it("returns no windows without messages", () => {
    expect(sessionizeDmMessages([])).toStrictEqual([]);
  });

  it("keeps messages less than 8 h apart in one window", () => {
    const windows = sessionizeDmMessages([messageAt(1, START), messageAt(2, START + GAP - 1)]);

    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({
      firstMessageId: "m001",
      startedAtMs: START,
      lastAtMs: START + GAP - 1,
    });
  });

  it("starts a new window after exactly 8 h of quiet", () => {
    expect(windowShape([messageAt(1, START), messageAt(2, START + GAP)])).toStrictEqual([
      { firstMessageId: "m001", size: 1 },
      { firstMessageId: "m002", size: 1 },
    ]);
  });

  it("caps a window at 40 messages and opens the next one with the 41st", () => {
    const messages = Array.makeBy(DM_WINDOW_MAX_MESSAGES + 1, (index) =>
      messageAt(index + 1, START + index * MINUTE),
    );

    expect(windowShape(messages)).toStrictEqual([
      { firstMessageId: "m001", size: 40 },
      { firstMessageId: "m041", size: 1 },
    ]);
  });

  it("starts a new window once the span reaches 3 days, even without a gap", () => {
    const steps = Duration.toMillis(DM_WINDOW_MAX_SPAN) / (6 * HOUR);
    const messages = Array.makeBy(steps + 2, (index) =>
      messageAt(index + 1, START + index * 6 * HOUR),
    );

    expect(windowShape(messages)).toStrictEqual([
      { firstMessageId: "m001", size: steps },
      { firstMessageId: `m0${steps + 1}`, size: 2 },
    ]);
  });

  it("orders messages by time, then id, and names the window after its first message", () => {
    const windows = sessionizeDmMessages([
      messageAt(3, START + MINUTE),
      messageAt(2, START),
      messageAt(1, START),
    ]);

    expect(Array.map(windows[0]?.messages ?? [], ({ id }) => id)).toStrictEqual([
      "m001",
      "m002",
      "m003",
    ]);
    expect(windows[0]?.firstMessageId).toBe("m001");
  });
});

describe("sessionMessagesFrom", () => {
  const messages = [
    messageAt(1, START),
    messageAt(2, START + GAP),
    messageAt(3, START + GAP + 10 * MINUTE),
    messageAt(4, START + GAP + 20 * MINUTE),
  ];
  const idsFrom = (atMs: number, id: string) =>
    Array.map(sessionMessagesFrom(Array.reverse(messages), { atMs, id }), (message) => message.id);

  it("walks back to the message that opened the session holding the start", () => {
    expect(idsFrom(START + GAP + 10 * MINUTE, "m003")).toStrictEqual(["m002", "m003", "m004"]);
  });

  it("starts at the first message after a deleted one when the gap before it opens a session", () => {
    expect(idsFrom(START + 1, "")).toStrictEqual(["m002", "m003", "m004"]);
  });

  it("keeps a start that already opens a session", () => {
    expect(idsFrom(START, "m001")).toStrictEqual(["m001", "m002", "m003", "m004"]);
  });

  it("returns nothing when no message sits at or after the start", () => {
    expect(idsFrom(START + 2 * GAP, "")).toStrictEqual([]);
  });
});

describe("nonGreetingWordCount", () => {
  it("drops greetings and thanks that open a message", () => {
    expect(nonGreetingWordCount("Hey! Thanks so much, the deploy is done")).toBe(6);
    expect(nonGreetingWordCount("Morning! Can you review the pricing doc before 3?")).toBe(8);
  });

  it("counts a message made only of small talk as zero", () => {
    expect(nonGreetingWordCount("lol 😂 ok")).toBe(0);
    expect(nonGreetingWordCount("   ")).toBe(0);
  });

  it("strips at most eight openers from the start of a message", () => {
    expect(nonGreetingWordCount(`${"ok ".repeat(10)}ship it`)).toBe(4);
  });

  it("keeps greeting words that appear mid-sentence", () => {
    expect(nonGreetingWordCount("We said hi to the new team")).toBe(7);
  });
});
