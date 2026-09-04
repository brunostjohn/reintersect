import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionConversation,
} from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { renderDecisionDocument } from "./document";
import {
  createNativeObjectReferenceResolver,
  createTextObjectReferenceResolver,
} from "./references";

const reference = {
  referenceId: "post-record",
  kind: "post",
  label: "Rollout plan",
  emoji: "🚀",
  contextLabel: "Launch",
  context: null,
} as const;

const circleReference = {
  referenceId: "circle-record",
  kind: "circle",
  label: "Launch",
  emoji: "🚀",
  contextLabel: null,
  description: null,
} as const;

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-record",
  referenceTime: "2026-09-03T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Launch plan" }],
  members: [{ memberId: "member-record", displayName: "Mara" }],
  references: [reference, circleReference],
  messages: [
    {
      messageId: "message-record",
      kind: "post",
      authorMemberId: "member-record",
      parentMessageId: null,
      createdAt: "2026-09-03T17:00:00.000Z",
      content: [
        { type: "text", text: "Use " },
        { type: "reference", kind: "post", referenceId: reference.referenceId },
        { type: "text", text: "." },
      ],
    },
  ],
} satisfies DecisionConversation;

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: conversation.members,
  decision: {
    id: "decision-record",
    statement: "Use the rollout plan",
    sources: [{ messageId: "message-record", quote: null }],
    contributors: [],
    category: "process",
    impactDomains: [],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const composition = {
  schemaVersion: "1",
  title: "Use the rollout plan",
  summary: [
    { type: "text", text: "Use ", evidence: [{ type: "decision", id: "decision-record" }] },
    { type: "reference", kind: "post", referenceId: reference.referenceId },
    { type: "text", text: " for launch.", evidence: [{ type: "decision", id: "decision-record" }] },
  ],
  context: [],
} satisfies DecisionComposition;

describe("decision object reference rendering", () => {
  it.effect("renders a native post mention at the model-selected sentence position", () =>
    Effect.gen(function* () {
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });
      const serialized = JSON.stringify(document);

      expect(serialized).toContain(
        JSON.stringify({
          itemType: "post",
          id: "post-record",
          text: "Rollout plan",
          emoji: "🚀",
          contextLabel: "Launch",
        }),
      );
    }),
  );

  it("renders deterministic text when interactivity is unavailable", () => {
    expect(createTextObjectReferenceResolver().render(reference)).toEqual({
      type: "text",
      text: "@Rollout plan",
    });
    expect(createNativeObjectReferenceResolver().render(reference)).toEqual({
      type: "mention",
      attrs: {
        itemType: "post",
        id: "post-record",
        text: "Rollout plan",
        emoji: "🚀",
        contextLabel: "Launch",
      },
    });
  });

  it.effect("separates adjacent inline references", () =>
    Effect.gen(function* () {
      const document = yield* renderDecisionDocument({
        extraction,
        conversation,
        composition: {
          ...composition,
          summary: [
            {
              type: "text",
              text: "Use ",
              evidence: [{ type: "decision", id: "decision-record" }],
            },
            { type: "reference", kind: "post", referenceId: reference.referenceId },
            {
              type: "reference",
              kind: "circle",
              referenceId: circleReference.referenceId,
            },
            {
              type: "text",
              text: ".",
              evidence: [{ type: "decision", id: "decision-record" }],
            },
          ],
        },
      });

      expect(document.content?.[0]?.content?.[2]).toEqual({ type: "text", text: " " });
    }),
  );
});
