import type { DecisionEvalFixture } from "#evals/decisions/extraction/types";
import { CORPUS } from "@reintersect/chat-structuring/corpus";
import { chatMessagesAt } from "@reintersect/chat-structuring/script";
import { actOver, latestAgreement } from "@reintersect/chat-structuring/status";
import { Array, Option, Record } from "effect";
import { describe, expect, it } from "vitest";
import {
  corpusSettledExamples,
  decisionSettledExamples,
} from "#evals/structuring/settled/examples";
import { HELDOUT_CASES, heldoutSettledExamples } from "#evals/structuring/settled/heldout/index";
import { rulesVerdict } from "#evals/structuring/settled/run";

const AT = "2026-08-13T16:00:00.000Z";

const fixture = (expectedOutcome: "decided" | "insufficient") =>
  ({
    name: `01-${expectedOutcome}`,
    conversation: {
      schemaVersion: "1",
      conversationId: "eval-1",
      referenceTime: AT,
      timezone: "UTC",
      anchorMessageId: null,
      title: [{ type: "text", text: "Replica alarm" }],
      members: [
        { memberId: "member-austin", displayName: "Austin" },
        { memberId: "member-fabia", displayName: "Fabia" },
      ],
      messages: [
        {
          messageId: "message-post",
          kind: "post",
          authorMemberId: "member-austin",
          parentMessageId: null,
          createdAt: AT,
          content: [{ type: "text", text: "we should add a replica lag alarm" }],
        },
        {
          messageId: "message-reply",
          kind: "reply",
          authorMemberId: "member-fabia",
          parentMessageId: "message-post",
          createdAt: "2026-08-13T16:05:00.000Z",
          content: [
            { type: "personMention", memberId: "member-austin" },
            { type: "text", text: " sounds good" },
          ],
        },
      ],
    },
    expectation: { expectedOutcome },
    goldGraph: null,
  }) as unknown as DecisionEvalFixture;

describe("settled examples", () => {
  it("turns a decided fixture into a positive plus self-agreement and pushback negatives", () => {
    const examples = decisionSettledExamples([fixture("decided"), fixture("insufficient")]);

    expect(Array.map(examples, ({ kind, expected }) => [kind, expected])).toEqual([
      ["agreed", true],
      ["selfAgreement", false],
      ["pushback", false],
    ]);
    expect(Array.map(examples, ({ messages }) => rulesVerdict(messages).agreed)).toEqual([
      true,
      false,
      false,
    ]);
    expect(examples[0]?.messages[1]).toMatchObject({
      text: "@Austin sounds good",
      mentions: ["member-austin"],
      replyToId: "message-post",
    });
  });

  it("builds one positive per corpus Agreed moment and cuts negatives before the first backing", () => {
    const examples = corpusSettledExamples();
    const moments = Array.reduce(
      CORPUS,
      0,
      (sum, script) => sum + script.expectations.agreed.length,
    );
    const negatives = Array.filter(examples, ({ kind }) => kind === "beforeAgreement");

    expect(Array.filter(examples, ({ kind }) => kind === "agreed")).toHaveLength(moments);
    expect(negatives.length).toBeGreaterThan(0);
    expect(Array.every(negatives, ({ expected }) => !expected)).toBe(true);
  });
});

const MIN_TOPIC_WORDS = 4;

describe("held-out settled examples", () => {
  const examples = heldoutSettledExamples();

  it("has about 40 uniquely named cases, weighted towards the failing negatives", () => {
    const ids = Array.map(examples, ({ id }) => id);

    expect(examples.length).toBeGreaterThanOrEqual(40);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Array.filter(examples, ({ expected }) => !expected).length).toBeGreaterThan(
      Array.filter(examples, ({ expected }) => expected).length,
    );
  });

  it("gets a settled candidate from the rules exactly where each case says production would ask", () => {
    const messagesOf = new Map(Array.map(examples, ({ id, messages }) => [id, messages] as const));

    expect(
      Array.filterMap(HELDOUT_CASES, (testCase) =>
        Option.liftPredicate(
          testCase.id,
          () =>
            Option.isSome(
              latestAgreement(actOver(messagesOf.get(`heldout/${testCase.id}`) ?? [])),
            ) !== testCase.candidate,
        ),
      ),
    ).toEqual([]);
  });

  it("shares no person or topic line with the fixture scripts, only short agreement tokens", () => {
    const corpusNames = new Set(
      Array.flatMap(CORPUS, ({ people }) => Array.map(people, ({ name }) => name.toLowerCase())),
    );
    const corpusLines = new Set(
      Array.flatMap(CORPUS, (script) =>
        Array.map(chatMessagesAt(script, Number.POSITIVE_INFINITY), ({ text }) =>
          text.toLowerCase(),
        ),
      ),
    );

    expect(
      Array.filter(
        Array.flatMap(examples, ({ people }) => Record.values(people)),
        (name) => corpusNames.has(name.toLowerCase()),
      ),
    ).toEqual([]);
    expect(
      Array.filter(
        Array.flatMap(examples, ({ messages }) => messages),
        ({ text }) =>
          text.split(" ").length >= MIN_TOPIC_WORDS && corpusLines.has(text.toLowerCase()),
      ),
    ).toEqual([]);
  });
});
