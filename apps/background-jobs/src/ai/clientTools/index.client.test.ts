import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { Either, Schema } from "effect";
import { ClientToolResultSchema } from "#ai/clientTools/index";

const decode = Schema.decodeUnknownEither(ClientToolResultSchema);

describe("ClientToolResultSchema", () => {
  it("accepts the answer the browser sends for a multiChoice prompt", () => {
    const payload = {
      messageId: createId(),
      toolCallId: "toolu_01",
      toolName: "multiChoice",
      output: {
        answers: [
          { question: "Which inbox?", selected: "reply", reply: "Work" },
          { question: "How far back?", selected: "userTyped", answer: "since Monday" },
          { question: "Include drafts?", selected: "skipped" },
        ],
      },
    };

    expect(decode(payload)).toStrictEqual(Either.right(payload));
  });

  it("accepts every createConnection outcome the consent card can report", () => {
    const outcomes = [
      { toolkitSlug: "gmail", outcome: "connected" },
      { toolkitSlug: "gmail", outcome: "alreadyConnected" },
      { toolkitSlug: "gmail", outcome: "cancelled" },
      { toolkitSlug: "gmail", outcome: "failed", reason: "Gmail: expired" },
    ];

    for (const output of outcomes) {
      expect(
        Either.isRight(
          decode({
            messageId: createId(),
            toolCallId: "toolu_01",
            toolName: "createConnection",
            output,
          }),
        ),
      ).toBe(true);
    }
  });

  it("rejects an output that does not belong to the named tool", () => {
    const mismatched = decode({
      messageId: createId(),
      toolCallId: "toolu_01",
      toolName: "createConnection",
      output: { answers: [] },
    });

    expect(Either.isLeft(mismatched)).toBe(true);
  });

  it("rejects a message id the agent could never have minted", () => {
    const forged = decode({
      messageId: "../../etc/passwd",
      toolCallId: "toolu_01",
      toolName: "multiChoice",
      output: { answers: [] },
    });

    expect(Either.isLeft(forged)).toBe(true);
  });
});
