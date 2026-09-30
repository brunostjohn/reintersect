import type { AgentUIMessage } from "#exports/ai/index";
import { agentErrorPart } from "@reintersect/database/agentFixtures";
import { AIProviderUsageLimitReachedCause } from "@reintersect/effect/errors";
import { Cause, Exit, FiberId, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { turnFailure, turnResultOf } from "./turnResult";

class DatabaseGoneError extends Schema.TaggedError<DatabaseGoneError>()("DatabaseGoneError", {}) {}

const message = (parts: AgentUIMessage["parts"]): AgentUIMessage => ({
  id: "assistant-1",
  role: "assistant",
  parts,
});

describe("turnResultOf", () => {
  it("reports a declined turn when the model refused", () => {
    expect(
      turnResultOf(
        message([
          { type: "text", text: "partial" },
          agentErrorPart({ kind: "provider-declined", phase: "failed" }),
        ]),
      ),
    ).toBe("declined");
  });

  it("reports an answered turn for any other error kind", () => {
    expect(
      turnResultOf(message([agentErrorPart({ kind: "provider-overloaded", phase: "failed" })])),
    ).toBe("answered");
  });

  it("reports an answered turn for a plain text reply", () => {
    expect(turnResultOf(message([{ type: "text", text: "done" }]))).toBe("answered");
  });
});

const usageLimit = new AIProviderUsageLimitReachedCause({
  provider: "AnthropicClaudeCode",
  window: "five-hour",
  scope: "account",
  planType: Option.none(),
  resetsAt: Option.none(),
  promoMessage: Option.none(),
  accountsExhausted: Option.none(),
  originalError: Option.none(),
  message: "limit reached",
});

describe("turnFailure", () => {
  it("reports a cancelled turn when the fiber was interrupted", () => {
    const failure = turnFailure({
      exit: Exit.failCause(Cause.interrupt(FiberId.none)),
      streamEnd: Option.none(),
    });

    expect(Option.getOrNull(failure)).toStrictEqual({ outcome: "cancelled" });
  });

  it("reports a failed turn for any other exit failure", () => {
    const failure = turnFailure({
      exit: Exit.fail(new DatabaseGoneError()),
      streamEnd: Option.none(),
    });

    expect(Option.getOrNull(failure)).toStrictEqual({ outcome: "failed" });
  });

  it("reports a provider error when the stream ended on a classified failure", () => {
    const failure = turnFailure({
      exit: Exit.void,
      streamEnd: Option.some({
        _tag: "failed",
        attempt: 4,
        providerCause: Option.some(usageLimit),
      }),
    });

    expect(Option.getOrNull(failure)).toStrictEqual({
      outcome: "provider_error",
      provider_cause: "AIProviderUsageLimitReachedCause",
    });
  });

  it("reports an unclassified provider error when nothing classified the failure", () => {
    const failure = turnFailure({
      exit: Exit.void,
      streamEnd: Option.some({ _tag: "failed", attempt: 1, providerCause: Option.none() }),
    });

    expect(Option.getOrNull(failure)).toStrictEqual({
      outcome: "provider_error",
      provider_cause: "unclassified",
    });
  });

  it("reports nothing for a completed or declined turn", () => {
    expect(
      Option.isNone(
        turnFailure({ exit: Exit.void, streamEnd: Option.some({ _tag: "completed" }) }),
      ),
    ).toBe(true);
    expect(
      Option.isNone(turnFailure({ exit: Exit.void, streamEnd: Option.some({ _tag: "declined" }) })),
    ).toBe(true);
    expect(Option.isNone(turnFailure({ exit: Exit.void, streamEnd: Option.none() }))).toBe(true);
  });
});
