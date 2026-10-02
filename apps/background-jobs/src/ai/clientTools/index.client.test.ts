import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { Either, Schema } from "effect";
import { ClientToolResultSchema, connectionPurposeSentence } from "#ai/clientTools/index";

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

  it("accepts several replies for a multi-select question and rejects an empty pick", () => {
    const answer = (replies: ReadonlyArray<string>) => ({
      messageId: createId(),
      toolCallId: "toolu_01",
      toolName: "multiChoice",
      output: { answers: [{ question: "Which checks?", selected: "replies", replies }] },
    });
    const several = answer(["Lint", "Tests"]);

    expect(decode(several)).toStrictEqual(Either.right(several));
    expect(Either.isLeft(decode(answer([])))).toBe(true);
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

describe("connectionPurposeSentence", () => {
  it("turns the model's purpose into the sentence the consent card shows", () => {
    expect(
      connectionPurposeSentence({
        toolkitName: "Linear",
        purpose: "read the issues assigned to you this sprint",
      }),
    ).toBe("To read the issues assigned to you this sprint.");
  });

  it("normalizes a purpose the model punctuated or capitalized itself", () => {
    expect(
      connectionPurposeSentence({ toolkitName: "Gmail", purpose: "  Draft your reply.  " }),
    ).toBe("To draft your reply.");
  });

  it("falls back to naming the account when the purpose is empty", () => {
    expect(connectionPurposeSentence({ toolkitName: "Notion", purpose: "   " })).toBe(
      "To use your Notion account.",
    );
  });
});
