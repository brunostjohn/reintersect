import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  PROMISE_CHECK_MESSAGES_MAX,
  PromiseCheckInputSchema,
  PromiseCheckOutputSchema,
} from "./promiseCheckTasks.ts";
import { STRUCTURING_TASK_SCHEMAS } from "./tasks.ts";

const decode = Schema.decodeUnknownEither(PromiseCheckOutputSchema);

const decodeInput = Schema.decodeUnknownEither(PromiseCheckInputSchema);

const stands = {
  verdict: "stands",
  evidenceMessageId: null,
  text: null,
  due: null,
  kind: null,
  confidence: 0.9,
};

const moved = {
  ...stands,
  verdict: "moved",
  evidenceMessageId: "m3",
  text: "Send the contract to Ana",
  due: { date: "2026-10-19", time: null },
};

const message = (id: string) => ({
  id,
  authorId: "mem_kai",
  authorKind: "member",
  createdAt: "2026-10-12T09:01:00.000Z",
  text: "I'll send the contract by Friday",
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

const input = (messages: ReadonlyArray<object>, omitted = 0) => ({
  source: "dm",
  at: "2026-10-16T14:00:00.000Z",
  people: { mem_kai: "Kai", mem_ana: "Ana" },
  timeZones: { mem_kai: "Europe/Dublin" },
  promise: {
    ownerId: "mem_kai",
    counterpartIds: ["mem_ana"],
    text: "Send the contract to Ana",
    dueAt: "2026-10-16T16:00:00.000Z",
    saidAt: "2026-10-12T09:01:00.000Z",
    messageId: "m2",
    changed: false,
  },
  messages,
  omitted,
});

describe("promise_check task output", () => {
  it("accepts each verdict with the fields it uses", () => {
    expect(Either.isRight(decode(stands))).toBe(true);
    expect(Either.isRight(decode(moved))).toBe(true);
    expect(Either.isRight(decode({ ...moved, due: null }))).toBe(true);
    expect(Either.isRight(decode({ ...stands, verdict: "closed", evidenceMessageId: "m4" }))).toBe(
      true,
    );
    expect(Either.isRight(decode({ ...stands, verdict: "done", evidenceMessageId: "m5" }))).toBe(
      true,
    );
    expect(Either.isRight(decode({ ...stands, verdict: "not_a_promise", kind: "noise" }))).toBe(
      true,
    );
    expect(
      Either.isRight(
        decode({
          ...stands,
          verdict: "not_a_promise",
          kind: "conditional",
          evidenceMessageId: "m4",
        }),
      ),
    ).toBe(true);
  });

  it("needs a cited line for moved, closed and done, and none for stands", () => {
    expect(Either.isLeft(decode({ ...moved, evidenceMessageId: null }))).toBe(true);
    expect(Either.isLeft(decode({ ...stands, verdict: "closed" }))).toBe(true);
    expect(Either.isLeft(decode({ ...stands, verdict: "done" }))).toBe(true);
    expect(Either.isLeft(decode({ ...stands, evidenceMessageId: "m3" }))).toBe(true);
  });

  it("keeps text and due for moved, and kind for not_a_promise", () => {
    expect(Either.isLeft(decode({ ...moved, text: null }))).toBe(true);
    expect(
      Either.isLeft(
        decode({ ...stands, verdict: "done", evidenceMessageId: "m5", text: "Send it" }),
      ),
    ).toBe(true);
    expect(Either.isLeft(decode({ ...stands, due: { date: "2026-10-19", time: null } }))).toBe(
      true,
    );
    expect(Either.isLeft(decode({ ...stands, verdict: "not_a_promise" }))).toBe(true);
    expect(Either.isLeft(decode({ ...stands, kind: "joke" }))).toBe(true);
    expect(Either.isLeft(decode({ ...stands, verdict: "not_a_promise", kind: "offer" }))).toBe(
      true,
    );
  });

  it("rejects an unknown verdict, a due expression and a confidence out of range", () => {
    expect(Either.isLeft(decode({ ...stands, verdict: "cancelled" }))).toBe(true);
    expect(Either.isLeft(decode({ ...moved, due: { date: "Monday", time: null } }))).toBe(true);
    expect(Either.isLeft(decode({ ...stands, confidence: 1.2 }))).toBe(true);
  });

  it("is registered as the promise_check task", () => {
    expect(STRUCTURING_TASK_SCHEMAS.promise_check.input).toBe(PromiseCheckInputSchema);
    expect(STRUCTURING_TASK_SCHEMAS.promise_check.output).toBe(PromiseCheckOutputSchema);
  });
});

describe("promise_check task input", () => {
  it("carries one promise and the lines around and after it", () => {
    expect(Either.isRight(decodeInput(input([message("m2"), message("m3")])))).toBe(true);
    expect(Either.isRight(decodeInput(input([message("m3")], 7)))).toBe(true);
  });

  it("needs at least one message, caps them, and counts what was left out from zero", () => {
    const tooMany = Array.from({ length: PROMISE_CHECK_MESSAGES_MAX + 1 }, (_, index) =>
      message(`m${index + 1}`),
    );

    expect(Either.isLeft(decodeInput(input([])))).toBe(true);
    expect(Either.isLeft(decodeInput(input(tooMany)))).toBe(true);
    expect(Either.isLeft(decodeInput(input([message("m2")], -1)))).toBe(true);
    expect(Either.isLeft(decodeInput(input([message("m2")], 1.5)))).toBe(true);
  });
});
