import type { DecidedDecisionExtraction, DecisionCompositionModelOutput } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { DecisionCompositionContext, prepareDecisionComposition } from "./context";
import { decodeDecisionComposition, decodeGeneratedDecisionComposition } from "./validation";

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [
    { memberId: "member-1", displayName: "Mara" },
    { memberId: "member-2", displayName: "Devin" },
  ],
  decision: {
    id: "decision-1",
    statement: "Route deliveries through the west bay",
    sources: [{ messageId: "message-1", quote: null }],
    contributors: [{ memberId: "member-1", kind: "proposed" }],
    category: "process",
    impactDomains: [],
    evidenceIds: ["evidence-1", "evidence-2", "evidence-3"],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      id: "evidence-1",
      kind: "observation",
      statement: "Mara observed that the west bay was clear.",
      sources: [{ messageId: "message-1", quote: null }],
      contributors: [{ memberId: "member-1", kind: "reported" }],
    },
    {
      id: "evidence-2",
      kind: "observation",
      statement: "Devin observed that the east bay was blocked.",
      sources: [{ messageId: "message-1", quote: null }],
      contributors: [{ memberId: "member-2", kind: "reported" }],
    },
    {
      id: "evidence-3",
      kind: "observation",
      statement: "Mara and Devin measured the delivery capacity.",
      sources: [{ messageId: "message-1", quote: null }],
      contributors: [
        { memberId: "member-1", kind: "reported" },
        { memberId: "member-2", kind: "reported" },
      ],
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const decode = (wire: Parameters<typeof decodeDecisionComposition>[0]) =>
  Effect.gen(function* () {
    const prepared = prepareDecisionComposition(extraction);

    return yield* decodeDecisionComposition(wire).pipe(
      Effect.provideService(DecisionCompositionContext, prepared),
    );
  });

const decodeGeneratedFrom = (
  preparedExtraction: DecidedDecisionExtraction,
  wire: DecisionCompositionModelOutput,
) =>
  Effect.gen(function* () {
    const prepared = prepareDecisionComposition(preparedExtraction);

    return yield* decodeGeneratedDecisionComposition(wire).pipe(
      Effect.provideService(DecisionCompositionContext, prepared),
    );
  });

const decodeGenerated = (wire: DecisionCompositionModelOutput) =>
  decodeGeneratedFrom(extraction, wire);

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

  it.effect("accepts a member who contributed to the neighboring claim", () =>
    Effect.gen(function* () {
      const result = yield* decode({
        title: "Route deliveries through the west bay",
        summary: [
          { type: "member", memberId: "member-1" },
          {
            type: "text",
            text: " observed that the west bay was clear.",
            evidence: [{ type: "evidence", id: "evidence-1" }],
          },
        ],
        context: [],
      });

      expect(result.summary).toHaveLength(2);
    }),
  );

  it.effect("rejects a globally known member who did not contribute to the neighboring claim", () =>
    Effect.gen(function* () {
      const error = yield* decode({
        title: "Route deliveries through the west bay",
        summary: [
          { type: "member", memberId: "member-2" },
          {
            type: "text",
            text: " observed that the west bay was clear.",
            evidence: [{ type: "evidence", id: "evidence-1" }],
          },
        ],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 0, "memberId"],
          message: "Member did not contribute to the attributed claim",
        },
      ]);
    }),
  );

  it.effect("attributes a connected member group to the same neighboring claim", () =>
    Effect.gen(function* () {
      const result = yield* decode({
        title: "Route deliveries through the west bay",
        summary: [
          { type: "member", memberId: "member-1" },
          { type: "text", text: " and ", evidence: [] },
          { type: "member", memberId: "member-2" },
          {
            type: "text",
            text: " measured the delivery capacity.",
            evidence: [{ type: "evidence", id: "evidence-3" }],
          },
        ],
        context: [],
      });

      expect(result.summary).toHaveLength(4);
    }),
  );

  it.effect("does not attribute a member across a sentence boundary", () =>
    Effect.gen(function* () {
      const error = yield* decode({
        title: "Route deliveries through the west bay",
        summary: [
          { type: "member", memberId: "member-1" },
          { type: "text", text: " was present.", evidence: [] },
          {
            type: "text",
            text: "The west bay was clear.",
            evidence: [{ type: "evidence", id: "evidence-1" }],
          },
        ],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 0, "memberId"],
          message: "Member is not followed by an attributed claim",
        },
      ]);
    }),
  );

  it.effect("accumulates invalid references in wire order", () =>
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
          message: "Unknown reference",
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

describe("decodeGeneratedDecisionComposition", () => {
  it.effect("resolves request-local node and member handles to persistent IDs", () =>
    Effect.gen(function* () {
      const result = yield* decodeGenerated({
        title: "Route deliveries through the west bay",
        summary: [
          { type: "member", memberId: "m1" },
          {
            type: "text",
            text: " observed that the west bay was clear.",
            refs: ["e1"],
          },
          {
            type: "text",
            text: " The team will use the west bay.",
            refs: ["d"],
          },
        ],
        context: [],
      });

      expect(result.summary).toEqual([
        { type: "member", memberId: "member-1" },
        {
          type: "text",
          text: " observed that the west bay was clear.",
          evidence: [{ type: "evidence", id: "evidence-1" }],
        },
        {
          type: "text",
          text: " The team will use the west bay.",
          evidence: [{ type: "decision", id: "decision-1" }],
        },
      ]);
    }),
  );

  it.effect("rejects persistent IDs, unknown handles, and member handles used as references", () =>
    Effect.gen(function* () {
      const error = yield* decodeGenerated({
        title: "Route deliveries through the west bay",
        summary: [
          {
            type: "text",
            text: "The plan cites invalid model references.",
            refs: ["evidence-1", "e404", "m1"],
          },
          { type: "member", memberId: "member-1" },
        ],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 0, "refs", 0],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 0, "refs", 1],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 0, "refs", 2],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 1, "memberId"],
          message: "Unknown reference",
        },
      ]);
    }),
  );

  it.effect("treats a handle-shaped persistent ID as opaque behind its emitted handle", () =>
    Effect.gen(function* () {
      const collidingExtraction = {
        ...extraction,
        decision: { ...extraction.decision, evidenceIds: ["e2", "e1"] },
        evidence: [
          { ...extraction.evidence[0], id: "e1" },
          { ...extraction.evidence[1], id: "e2" },
        ],
      };
      const result = yield* decodeGeneratedFrom(collidingExtraction, {
        title: "Route deliveries through the west bay",
        summary: [
          {
            type: "text",
            text: "The cited observation supports the route.",
            refs: ["e1"],
          },
        ],
        context: [],
      });

      expect(result.summary).toEqual([
        {
          type: "text",
          text: "The cited observation supports the route.",
          evidence: [{ type: "evidence", id: "e2" }],
        },
      ]);
    }),
  );
});
