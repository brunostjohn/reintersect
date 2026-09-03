import type { DecidedDecisionExtraction } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { normalizeDecisionComposition } from "./validation";

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "member-1", displayName: "Mara" }],
  decision: {
    id: "decision-1",
    statement: "Route deliveries through the west bay",
    sources: [{ messageId: "message-1", quote: null }],
    contributors: [{ memberId: "member-1", kind: "proposed" }],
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

describe("normalizeDecisionComposition", () => {
  it.effect("keeps a summary text segment's wire path after a member segment", () =>
    Effect.gen(function* () {
      const error = yield* normalizeDecisionComposition(extraction, {
        title: "Route deliveries through the west bay",
        summary: [
          { type: "member", memberId: "member-1" },
          {
            type: "text",
            text: "The plan cites an unavailable source.",
            evidence: [{ type: "evidence", id: "evidence-404" }],
          },
        ],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issue).toEqual({
        code: "unknown_reference",
        path: ["summary", 1, "evidence"],
        message: "Unknown reference",
      });
    }),
  );

  it.effect("keeps context content's wire path after a member segment", () =>
    Effect.gen(function* () {
      const error = yield* normalizeDecisionComposition(extraction, {
        title: "Route deliveries through the west bay",
        summary: [{ type: "text", text: "The team has a plan.", evidence: [] }],
        context: [
          {
            title: "Supporting context",
            content: [
              { type: "member", memberId: "member-1" },
              {
                type: "text",
                text: "The context cites an unavailable source.",
                evidence: [{ type: "evidence", id: "evidence-404" }],
              },
            ],
          },
        ],
      }).pipe(Effect.flip);

      expect(error.issue).toEqual({
        code: "unknown_reference",
        path: ["context", 0, "content", 1, "evidence"],
        message: "Unknown reference",
      });
    }),
  );

  it.effect("points an invalid member reference at its wire segment", () =>
    Effect.gen(function* () {
      const error = yield* normalizeDecisionComposition(extraction, {
        title: "Route deliveries through the west bay",
        summary: [{ type: "member", memberId: "member-404" }],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issue).toEqual({
        code: "unknown_reference",
        path: ["summary", 0, "memberId"],
        message: "Unknown reference",
      });
    }),
  );
});
