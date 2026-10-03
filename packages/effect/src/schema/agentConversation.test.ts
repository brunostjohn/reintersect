import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { ExecuteCallWindowSchema, ExecuteSystemEventDataSchema } from "./agentConversation";

const BRIEF = { kind: "execute", postId: "post-1" } as const;

const CALL = { callId: "call-1", echoId: "request-7", fromMs: 64_000, toMs: 184_000 } as const;

describe("ExecuteSystemEventDataSchema", () => {
  it("reads a brief started from a call with its window", () => {
    expect(
      Schema.decodeUnknownSync(ExecuteSystemEventDataSchema)({ ...BRIEF, call: CALL }),
    ).toStrictEqual({ ...BRIEF, call: CALL });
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
});
