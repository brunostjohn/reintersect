import type { OpenPromise } from "#dmExtras/promises/prompt";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { chatMessage, minutesAfter } from "#circleChat/testFixtures";
import {
  PROMISE_JEV_GATE_BEFORE_MESSAGES,
  PROMISE_JEV_STATE_MESSAGE_MAX_CHARS,
} from "#dmExtras/promises/jevQuestions";
import { promiseGateJevState, promiseKeyJevState } from "#dmExtras/promises/jevState";

const PEOPLE = { ada: "Ada", kai: "Kai", mira: "Mira" };

const TIME_ZONES = { kai: "Europe/Dublin" };

const KAI_LINE = chatMessage({
  id: "m5",
  authorId: "kai",
  text: "I'll send the deck tonight",
  createdAt: minutesAfter(4),
});

const MESSAGES = [
  chatMessage({ id: "m1", authorId: "mira", text: "morning all" }),
  chatMessage({ id: "m2", authorId: "ada", text: "standup in five", createdAt: minutesAfter(1) }),
  chatMessage({ id: "m3", authorId: "mira", text: "on my way", createdAt: minutesAfter(2) }),
  chatMessage({
    id: "m4",
    authorId: "ada",
    text: "can you send me the launch deck?",
    createdAt: minutesAfter(3),
  }),
  KAI_LINE,
  chatMessage({ id: "m6", authorId: "ada", text: "thank you", createdAt: minutesAfter(5) }),
];

const PROMISE = {
  messageId: "m5",
  ownerId: "kai",
  counterpartIds: ["ada"],
  text: "Send the launch deck",
  dueAt: Option.some(new Date("2026-10-10T16:00:00.000Z")),
};

const OPEN: ReadonlyArray<OpenPromise> = [
  {
    alias: "P1",
    ownerId: "kai",
    counterpartIds: ["ada"],
    text: "Send the launch deck",
    dueAt: "2026-10-10T16:00:00.000Z",
    saidAt: "2026-10-09T10:00:00.000Z",
  },
  {
    alias: "P2",
    ownerId: "mira",
    counterpartIds: ["kai"],
    text: "Review the pricing page",
    dueAt: null,
    saidAt: "2026-10-09T11:00:00.000Z",
  },
  {
    alias: "P3",
    ownerId: "mira",
    counterpartIds: ["ada"],
    text: "Book the offsite venue",
    dueAt: null,
    saidAt: "2026-10-09T12:00:00.000Z",
  },
];

describe("promiseKeyJevState", () => {
  it("shows the line, the three lines before it, the next line and the promise as it was read", () => {
    expect(
      promiseKeyJevState({
        source: "circleChat",
        messages: MESSAGES,
        people: PEOPLE,
        timeZones: TIME_ZONES,
        promise: PROMISE,
      }),
    ).toEqual({
      where: "a team chat",
      line: { author: "Kai", text: "I'll send the deck tonight" },
      before: [
        { author: "Ada", text: "standup in five" },
        { author: "Mira", text: "on my way" },
        { author: "Ada", text: "can you send me the launch deck?" },
      ],
      after: { author: "Ada", text: "thank you" },
      promise: { text: "Send the launch deck", due: "Sat 2026-10-10 17:00", made_to: ["Ada"] },
    });
  });

  it("has no next line for the newest message and no due when none was read", () => {
    const state = promiseKeyJevState({
      source: "dm",
      messages: Array.take(MESSAGES, 5),
      people: PEOPLE,
      timeZones: {},
      promise: { ...PROMISE, dueAt: Option.none() },
    });

    expect(state.after).toBeNull();
    expect(state.promise.due).toBeNull();
    expect(state.where).toBe("a direct conversation between two people");
  });

  it("clips a long line", () => {
    const long = chatMessage({ id: "m7", authorId: "kai", text: "a".repeat(900) });
    const state = promiseKeyJevState({
      source: "call",
      messages: [long],
      people: PEOPLE,
      timeZones: {},
      promise: { ...PROMISE, messageId: "m7" },
    });

    expect(state.line.text).toHaveLength(PROMISE_JEV_STATE_MESSAGE_MAX_CHARS);
    expect(state.before).toEqual([]);
  });
});

describe("promiseGateJevState", () => {
  it("lists only the open promises the author made or had made to them", () => {
    const state = promiseGateJevState({
      source: "circleChat",
      message: KAI_LINE,
      earlier: Array.take(MESSAGES, 4),
      people: PEOPLE,
      timeZones: TIME_ZONES,
      open: OPEN,
    });

    expect(state.line).toEqual({ author: "Kai", text: "I'll send the deck tonight" });
    expect(state.open_promises).toEqual([
      {
        whose: "author",
        by: "Kai",
        made_to: ["Ada"],
        text: "Send the launch deck",
        due: "Sat 2026-10-10 17:00",
      },
      { whose: "other", by: "Mira", made_to: ["Kai"], text: "Review the pricing page", due: null },
    ]);
  });

  it("keeps the newest lines before it", () => {
    const earlier = Array.makeBy(9, (index) =>
      chatMessage({ id: `e${index}`, text: `line ${index}`, createdAt: minutesAfter(index) }),
    );
    const state = promiseGateJevState({
      source: "dm",
      message: chatMessage({ id: "last", text: "sent!", createdAt: minutesAfter(10) }),
      earlier,
      people: PEOPLE,
      timeZones: {},
      open: [],
    });

    expect(state.before).toHaveLength(PROMISE_JEV_GATE_BEFORE_MESSAGES);
    expect(Array.last(state.before)).toEqual(Option.some({ author: "Someone", text: "line 8" }));
    expect(state.open_promises).toEqual([]);
  });
});
