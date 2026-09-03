import type { DecidedDecisionExtraction } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { DecisionCompositionContext, prepareDecisionComposition } from "./context";
import { decodeDecisionComposition } from "./validation";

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

const decode = (wire: Parameters<typeof decodeDecisionComposition>[0]) =>
  Effect.gen(function* () {
    const prepared = yield* prepareDecisionComposition(extraction);

    return yield* decodeDecisionComposition(wire).pipe(
      Effect.provideService(DecisionCompositionContext, prepared),
    );
  });

describe("decodeDecisionComposition", () => {
  it.effect("keeps a summary text segment's wire path after a member segment", () =>
    Effect.gen(function* () {
      const error = yield* decode({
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

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 1, "evidence", 0],
          message: "Unknown reference",
        },
      ]);
    }),
  );

  it.effect("keeps context content's wire path after a member segment", () =>
    Effect.gen(function* () {
      const error = yield* decode({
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

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["context", 0, "content", 1, "evidence", 0],
          message: "Unknown reference",
        },
      ]);
    }),
  );

  it.effect("points an invalid member reference at its wire segment", () =>
    Effect.gen(function* () {
      const error = yield* decode({
        title: "Route deliveries through the west bay",
        summary: [{ type: "member", memberId: "member-404" }],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 0, "memberId"],
          message: "Unknown reference",
        },
      ]);
    }),
  );

  it.effect("accumulates duplicate and invalid references in wire order", () =>
    Effect.gen(function* () {
      const error = yield* decode({
        title: "Route deliveries through the west bay",
        summary: [
          {
            type: "text",
            text: "The plan cites unavailable sources twice.",
            evidence: [
              { type: "evidence", id: "evidence-404" },
              { type: "evidence", id: "evidence-404" },
              { type: "goal", id: "decision-1" },
            ],
          },
          { type: "member", memberId: "member-404" },
        ],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "composition_invariant",
          path: ["summary", 0, "evidence"],
          message: "A text segment repeats the same evidence reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 0, "evidence", 0],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 0, "evidence", 1],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 0, "evidence", 2],
          message: "Reference type does not match the supplied node",
        },
        {
          code: "unknown_reference",
          path: ["summary", 1, "memberId"],
          message: "Unknown reference",
        },
      ]);
    }),
  );
});
