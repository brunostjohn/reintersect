import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  ExecuteCallWindowSchema,
  ExecuteSystemEventDataSchema,
  isLiveCallWindow,
} from "./agentConversation";

const BRIEF = { kind: "execute", postId: "post-1" } as const;

const CALL = { callId: "call-1", echoId: "request-7", fromMs: 64_000, toMs: 184_000 } as const;

const RECAP = {
  callId: "call-1",
  source: "recap",
  nextStepIndex: 2,
  fromMs: 64_000,
  toMs: 184_000,
} as const;

describe("ExecuteSystemEventDataSchema", () => {
  it("reads a brief started from a call with its window", () => {
    expect(
      Schema.decodeUnknownSync(ExecuteSystemEventDataSchema)({ ...BRIEF, call: CALL }),
    ).toStrictEqual({ ...BRIEF, call: CALL });
  });

  it("reads a brief started from a recap next step", () => {
    expect(
      Schema.decodeUnknownSync(ExecuteSystemEventDataSchema)({ ...BRIEF, call: RECAP }),
    ).toStrictEqual({ ...BRIEF, call: RECAP });
  });

  it("reads a brief started outside a call", () => {
    expect(Schema.decodeUnknownSync(ExecuteSystemEventDataSchema)(BRIEF)).toStrictEqual(BRIEF);
  });

  it("reads the agent and model a brief started with", () => {
    const model = {
      conversationType: "claudeCode",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-5-5",
      reasoningEffort: "high",
    } as const;

    expect(
      Schema.decodeUnknownSync(ExecuteSystemEventDataSchema)({ ...BRIEF, model }),
    ).toStrictEqual({ ...BRIEF, model });
  });

  it("rejects a fractional window bound", () => {
    expect(() =>
      Schema.decodeUnknownSync(ExecuteSystemEventDataSchema)({
        ...BRIEF,
        call: { ...CALL, fromMs: 64_000.5 },
      }),
    ).toThrow();
  });
});

describe("ExecuteCallWindowSchema", () => {
  const decode = Schema.decodeUnknownEither(ExecuteCallWindowSchema);

  it("accepts a window that starts at zero", () => {
    expect(Either.isRight(decode({ ...CALL, fromMs: 0 }))).toBe(true);
  });

  it("rejects an empty or overlong echo id", () => {
    expect(Either.isLeft(decode({ ...CALL, echoId: "" }))).toBe(true);
    expect(Either.isLeft(decode({ ...CALL, echoId: "e".repeat(201) }))).toBe(true);
    expect(Either.isRight(decode({ ...CALL, echoId: "e".repeat(200) }))).toBe(true);
  });

  it("rejects a negative start and a window that does not end after it starts", () => {
    expect(Either.isLeft(decode({ ...CALL, fromMs: -1 }))).toBe(true);
    expect(Either.isLeft(decode({ ...CALL, toMs: CALL.fromMs }))).toBe(true);
    expect(Either.isLeft(decode({ ...CALL, toMs: CALL.fromMs - 1 }))).toBe(true);
  });

  it("reads a recap next step by its index, without an echo id", () => {
    const decoded = Either.getOrThrow(decode(RECAP));

    expect(decoded).toStrictEqual(RECAP);
    expect(isLiveCallWindow(decoded)).toBe(false);
  });

  it("rejects a recap window without a whole, non-negative next step index", () => {
    const { callId, source, fromMs, toMs } = RECAP;

    expect(Either.isLeft(decode({ callId, source, fromMs, toMs }))).toBe(true);
    expect(Either.isLeft(decode({ ...RECAP, nextStepIndex: -1 }))).toBe(true);
    expect(Either.isLeft(decode({ ...RECAP, nextStepIndex: 1.5 }))).toBe(true);
  });

  it("keeps an echo id window without a source on the live path", () => {
    expect(isLiveCallWindow(Either.getOrThrow(decode(CALL)))).toBe(true);
    expect(isLiveCallWindow(Either.getOrThrow(decode({ ...CALL, source: "live" })))).toBe(true);
  });

  it("rejects a recap window that does not end after it starts", () => {
    expect(Either.isLeft(decode({ ...RECAP, toMs: RECAP.fromMs }))).toBe(true);
  });
});
