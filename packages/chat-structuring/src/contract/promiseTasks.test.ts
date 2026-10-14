import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  PROMISE_OPEN_MAX,
  PROMISE_TEXT_MAX_LENGTH,
  PromiseInputSchema,
  PromiseOutputSchema,
} from "./promiseTasks.ts";
import { STRUCTURING_TASK_SCHEMAS } from "./tasks.ts";

const decode = Schema.decodeUnknownEither(PromiseOutputSchema);

const decodeInput = Schema.decodeUnknownEither(PromiseInputSchema);

const promise = {
  key: "N1",
  messageId: "m2",
  ownerId: "mem_kai",
  counterpartIds: ["mem_ana"],
  text: "Send the contract to Ana",
  due: { date: "2026-10-16", time: "17:00" },
  confidence: 0.9,
  replaces: null,
};

const answer = (promises: ReadonlyArray<object>, withdrawals: ReadonlyArray<object> = []) => ({
  promises,
  withdrawals,
});

const message = (id: string) => ({
  id,
  authorId: "mem_kai",
  authorKind: "member",
  createdAt: "2026-10-13T10:00:00.000Z",
  text: "actually Monday instead",
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

const openPromise = (alias: string) => ({
  alias,
  ownerId: "mem_kai",
  counterpartIds: ["mem_ana"],
  text: "Send the contract to Ana",
  dueAt: "2026-10-16T16:00:00.000Z",
  saidAt: "2026-10-12T09:00:00.000Z",
});

const input = (openPromises: ReadonlyArray<object>, aliases: ReadonlyArray<string>) => ({
  source: "dm",
  at: "2026-10-13T10:05:00.000Z",
  people: { mem_kai: "Kai", mem_ana: "Ana" },
  timeZones: { mem_kai: "Europe/Dublin" },
  targets: [{ message: message("m2"), context: [], canChange: aliases, canRelease: aliases }],
  openPromises,
});

describe("promise task output", () => {
  it("accepts a promise with a local due date and time", () => {
    expect(Either.isRight(decode(answer([promise])))).toBe(true);
    expect(Either.isRight(decode(answer([{ ...promise, due: null }])))).toBe(true);
    expect(
      Either.isRight(decode(answer([{ ...promise, due: { date: "2026-10-16", time: null } }]))),
    ).toBe(true);
  });

  it("rejects a due expression instead of a date, and an impossible time", () => {
    expect(
      Either.isLeft(decode(answer([{ ...promise, due: { date: "Friday", time: null } }]))),
    ).toBe(true);
    expect(
      Either.isLeft(decode(answer([{ ...promise, due: { date: "2026-10-16", time: "25:00" } }]))),
    ).toBe(true);
  });

  it("caps the promise text", () => {
    expect(
      Either.isLeft(
        decode(answer([{ ...promise, text: "x".repeat(PROMISE_TEXT_MAX_LENGTH + 1) }])),
      ),
    ).toBe(true);
    expect(Either.isLeft(decode(answer([{ ...promise, text: "" }])))).toBe(true);
  });

  it("lets a promise replace a stored one or an earlier one in the same answer", () => {
    expect(Either.isRight(decode(answer([{ ...promise, replaces: "P3" }])))).toBe(true);
    expect(
      Either.isRight(decode(answer([promise, { ...promise, key: "N2", replaces: "N1" }]))),
    ).toBe(true);
    expect(Either.isLeft(decode(answer([{ ...promise, replaces: "m1" }])))).toBe(true);
    expect(Either.isLeft(decode(answer([{ ...promise, key: "first" }])))).toBe(true);
  });

  it("accepts a withdrawal that points at a promise, and needs the list to be there", () => {
    expect(
      Either.isRight(decode(answer([], [{ messageId: "m3", promise: "P1", confidence: 0.8 }]))),
    ).toBe(true);
    expect(
      Either.isLeft(
        decode(answer([], [{ messageId: "m3", promise: "the report", confidence: 1 }])),
      ),
    ).toBe(true);
    expect(Either.isLeft(decode({ promises: [promise] }))).toBe(true);
  });

  it("is registered as the promise task", () => {
    expect(STRUCTURING_TASK_SCHEMAS.promise.output).toBe(PromiseOutputSchema);
  });
});

describe("promise task input", () => {
  it("carries the open promises by alias and what each target may change", () => {
    expect(Either.isRight(decodeInput(input([openPromise("P1")], ["P1"])))).toBe(true);
    expect(Either.isRight(decodeInput(input([], [])))).toBe(true);
    expect(Either.isRight(decodeInput(input([{ ...openPromise("P1"), dueAt: null }], [])))).toBe(
      true,
    );
  });

  it("rejects a promise named by anything but an alias, and more than the cap", () => {
    expect(Either.isLeft(decodeInput(input([openPromise("promise-row-id")], [])))).toBe(true);
    expect(Either.isLeft(decodeInput(input([], ["promise-row-id"])))).toBe(true);
    expect(
      Either.isLeft(
        decodeInput(
          input(
            Array.from({ length: PROMISE_OPEN_MAX + 1 }, (_, index) =>
              openPromise(`P${index + 1}`),
            ),
            [],
          ),
        ),
      ),
    ).toBe(true);
  });
});
