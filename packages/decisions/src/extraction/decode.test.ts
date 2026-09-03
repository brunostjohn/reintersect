import type { DecisionConversation, DecisionExtractionWire } from "#schemas";
import type { DecisionValidationIssue } from "#shared/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareDecisionConversation } from "#conversation/index";
import { DecisionExtractionContext, prepareDecisionExtraction } from "./context";
import { decodeDecisionExtraction, decodePreparedDecisionExtraction } from "./decode";

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-1",
  referenceTime: "2026-08-13T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Replica lag" }],
  members: [
    { memberId: "member-1", displayName: "Fabia" },
    { memberId: "member-2", displayName: "Bruno" },
  ],
  messages: [
    {
      messageId: "message-1",
      kind: "post",
      authorMemberId: "member-1",
      parentMessageId: null,
      createdAt: "2026-08-13T17:00:00.000Z",
      content: [{ type: "text", text: "Replica lag stayed high for two minutes." }],
    },
  ],
} satisfies DecisionConversation;

const wire = {
  outcome: "decided",
  decision: {
    statement: "Monitor replica lag.",
    contributors: [{ memberId: "m1", kind: "proposed" }],
    sources: [{ messageId: "message-1", quote: null }],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: ["evidence-1"],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      id: "evidence-1",
      kind: "incident",
      statement: "Replica lag stayed high.",
      contributors: [{ memberId: "m1", kind: "reported" }],
      sources: [{ messageId: "message-1", quote: "Replica lag stayed high for two minutes." }],
    },
  ],
  options: [
    {
      id: "option-1",
      disposition: "chosen",
      statement: "Monitor replica lag.",
      contributors: [{ memberId: "m1", kind: "proposed" }],
      sources: [{ messageId: "message-1", quote: null }],
    },
  ],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies DecisionExtractionWire;

const expectIssue = (
  issues: readonly DecisionValidationIssue[],
  expected: Pick<DecisionValidationIssue, "code" | "path" | "message">,
) => expect(issues).toContainEqual(expect.objectContaining(expected));

describe("decision extraction decode", () => {
  it.effect("restores persistent member identities from the supplied request context", () =>
    Effect.gen(function* () {
      const preparedConversation = yield* prepareDecisionConversation(conversation);
      const preparedExtraction = prepareDecisionExtraction(preparedConversation);
      const extraction = yield* decodePreparedDecisionExtraction(wire).pipe(
        Effect.provideService(DecisionExtractionContext, preparedExtraction),
      );

      expect(extraction.outcome).toBe("decided");
      if (extraction.outcome !== "decided") throw new Error("Expected a decided extraction");

      expect(extraction.members).toEqual(conversation.members);
      expect(extraction.decision.contributors).toEqual([
        { memberId: "member-1", kind: "proposed" },
      ]);
      expect(extraction.evidence[0]?.contributors).toEqual([
        { memberId: "member-1", kind: "reported" },
      ]);
      expect(JSON.stringify(extraction)).not.toContain('"memberId":"m1"');
    }),
  );

  it.effect("reports each missing reference at its value index", () => {
    const invalid = {
      ...wire,
      decision: {
        ...wire.decision,
        evidenceIds: ["missing-evidence-1", "missing-evidence-2"],
      },
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues).toHaveLength(2);
      expectIssue(error.issues, {
        code: "unknown_reference",
        path: ["decision", "evidenceIds", 0],
        message: "Unknown reference",
      });
      expectIssue(error.issues, {
        code: "unknown_reference",
        path: ["decision", "evidenceIds", 1],
        message: "Unknown reference",
      });
    });
  });

  it.effect("keeps only the handle-scoped diagnostic for an unknown member handle", () => {
    const invalid = {
      ...wire,
      decision: {
        ...wire.decision,
        contributors: [{ memberId: "m7", kind: "proposed" }],
      },
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues).toHaveLength(1);
      expectIssue(error.issues, {
        code: "unknown_reference",
        path: ["decision", "contributors", 0, "memberId"],
        message: 'Unknown member handle "m7". Valid member handles are m1 through m2.',
      });
      expect(JSON.stringify(error.issues)).not.toContain("member-1");
      expect(JSON.stringify(error.issues)).not.toContain("member-2");
    });
  });
});
