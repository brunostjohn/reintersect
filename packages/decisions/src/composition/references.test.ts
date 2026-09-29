import type {
  DecidedDecisionExtraction,
  DecisionCompositionModelOutput,
  DecisionConversation,
  DecisionObjectReference,
} from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareDecisionConversation } from "#conversation/index";
import { DecisionCompositionContext, prepareDecisionComposition } from "./context";
import { analyzeDecisionCompositionReferences } from "./referenceDiagnostics";
import { decodeDecisionComposition, decodeGeneratedDecisionComposition } from "./validation";

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "member-record", displayName: "Mara" }],
  decision: {
    id: "decision-record",
    statement: "Use the launch circle and its rollout post",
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

const references = [
  {
    referenceId: "circle-record",
    kind: "circle",
    label: "Launch",
    emoji: "🚀",
    contextLabel: null,
    description: "Coordinates the launch.",
  },
  {
    referenceId: "post-record",
    kind: "post",
    label: "Rollout plan",
    emoji: "🚀",
    contextLabel: "Launch",
    context: null,
  },
] satisfies readonly DecisionObjectReference[];

const generated = {
  title: "Use the launch plan",
  summary: [
    { type: "text", text: "Use ", refs: ["d"] },
    { type: "reference", referenceId: "r1" },
    { type: "text", text: " and ", refs: [] },
    { type: "reference", referenceId: "r2" },
    { type: "text", text: ", then return to ", refs: [] },
    { type: "reference", referenceId: "r1" },
    { type: "text", text: ".", refs: ["d"] },
  ],
  context: [],
} satisfies DecisionCompositionModelOutput;

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-record",
  referenceTime: "2026-09-03T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [
    { type: "text", text: "Launch plan in " },
    { type: "reference", kind: "circle", referenceId: "circle-record" },
  ],
  members: extraction.members,
  references,
  messages: [
    {
      messageId: "message-record",
      kind: "post",
      authorMemberId: "member-record",
      parentMessageId: null,
      createdAt: "2026-09-03T17:00:00.000Z",
      content: [
        { type: "text", text: "Use " },
        { type: "reference", kind: "post", referenceId: "post-record" },
        { type: "text", text: ", then return to " },
        { type: "reference", kind: "post", referenceId: "post-record" },
        { type: "text", text: "." },
      ],
    },
  ],
} satisfies DecisionConversation;

const prepareWithReferences = Effect.gen(function* () {
  const preparedConversation = yield* prepareDecisionConversation(conversation);

  return prepareDecisionComposition(extraction, preparedConversation);
});

describe("composition object references", () => {
  it.effect("round-trips repeated local handles to exact stored object identities", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareWithReferences;
      const composition = yield* decodeGeneratedDecisionComposition(generated).pipe(
        Effect.provideService(DecisionCompositionContext, prepared),
      );

      expect(prepared.projection.references).toEqual([
        {
          referenceId: "r1",
          kind: "circle",
          name: "Launch",
          description: "Coordinates the launch.",
        },
        {
          referenceId: "r2",
          kind: "post",
          title: "Rollout plan",
          circleName: "Launch",
          context: null,
        },
      ]);
      expect(prepared.projection.governingDecision.referenceCandidates).toEqual(["r1", "r2"]);
      expect(composition.summary).toEqual([
        { type: "text", text: "Use ", evidence: [{ type: "decision", id: "decision-record" }] },
        { type: "reference", kind: "circle", referenceId: "circle-record" },
        { type: "text", text: " and ", evidence: [] },
        { type: "reference", kind: "post", referenceId: "post-record" },
        { type: "text", text: ", then return to ", evidence: [] },
        { type: "reference", kind: "circle", referenceId: "circle-record" },
        { type: "text", text: ".", evidence: [{ type: "decision", id: "decision-record" }] },
      ]);
      expect(JSON.stringify(prepared.projection)).not.toContain("circle-record");
      expect(JSON.stringify(prepared.projection)).not.toContain("post-record");
    }),
  );

  it.effect("rejects member, graph, and unknown handles at exact reference segment paths", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareWithReferences;
      const error = yield* decodeGeneratedDecisionComposition({
        title: generated.title,
        summary: [
          { type: "text", text: "Use the supplied objects.", refs: ["d"] },
          { type: "reference", referenceId: "m1" },
          { type: "reference", referenceId: "d" },
          { type: "reference", referenceId: "r9" },
        ],
        context: [],
      }).pipe(Effect.provideService(DecisionCompositionContext, prepared), Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 1, "referenceId"],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 2, "referenceId"],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 3, "referenceId"],
          message: "Unknown reference",
        },
      ]);
    }),
  );

  it.effect("uses the same sealed mapping for repeated decode attempts", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareWithReferences;
      const decode = decodeGeneratedDecisionComposition(generated).pipe(
        Effect.provideService(DecisionCompositionContext, prepared),
      );
      const [initial, repair] = yield* Effect.all([decode, decode]);

      expect(repair).toEqual(initial);
      expect(prepared.handles.entries().filter((entry) => entry.kind === "reference")).toHaveLength(
        2,
      );
    }),
  );

  it.effect("rejects canonical references that are absent or have the wrong object kind", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareWithReferences;
      const error = yield* decodeDecisionComposition({
        title: generated.title,
        summary: [
          { type: "text", text: "Use the launch objects.", evidence: [] },
          { type: "reference", kind: "post", referenceId: "circle-record" },
          { type: "reference", kind: "circle", referenceId: "missing" },
        ],
        context: [],
      }).pipe(Effect.provideService(DecisionCompositionContext, prepared), Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 1, "referenceId"],
          message: "Unknown reference",
        },
        {
          code: "unknown_reference",
          path: ["summary", 2, "referenceId"],
          message: "Unknown reference",
        },
      ]);
    }),
  );

  it.effect("measures structured, invalid, and plain-label output without validating it", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareWithReferences;
      const diagnostics = analyzeDecisionCompositionReferences({
        composition: {
          title: generated.title,
          summary: [
            { type: "text", text: "Use Launch and Rollout plan.", refs: ["d"] },
            { type: "reference", referenceId: "r1" },
            { type: "reference", referenceId: "r2" },
            { type: "reference", referenceId: "missing" },
          ],
          context: [],
        },
        references: prepared.projection.references,
      });

      expect(diagnostics).toEqual({
        circleSegments: 1,
        invalidSegments: 1,
        plainCircleLabels: 1,
        plainPostLabels: 1,
        plainResourceLabels: 0,
        postSegments: 1,
        resourceSegments: 0,
        suppliedCircleReferences: 1,
        suppliedPostReferences: 1,
        suppliedResourceReferences: 0,
      });
    }),
  );
});

describe("composition resource references", () => {
  const issueRef = "linear:issue:REI-482";
  const resourceReference = {
    referenceId: issueRef,
    kind: "resource",
    label: "REI-482 · Retry the sync",
    emoji: null,
    provider: "linear",
    identifier: "REI-482",
    url: "https://linear.app/acme/issue/REI-482",
    contextLabel: "Linear issue",
    objectKind: "issue",
    state: "In Progress",
    linkedToPost: true,
    parts: [
      {
        partId: "body",
        kind: "body",
        author: "Morgan",
        bot: false,
        url: "https://linear.app/acme/issue/REI-482",
        text: "The cursor expires after ninety seconds.",
        truncated: false,
        createdAt: "2026-09-02T10:00:00.000Z",
      },
    ],
    coverage: "complete",
    omittedKinds: [],
    capturedAt: "2026-09-03T18:00:00.000Z",
    unavailableReason: null,
  } satisfies DecisionObjectReference;
  const resourceExtraction = {
    ...extraction,
    decision: { ...extraction.decision, evidenceIds: ["evidence-record"] },
    evidence: [
      {
        id: "evidence-record",
        kind: "incident",
        statement: "The cursor expires after ninety seconds.",
        contributors: [],
        sources: [{ referenceId: issueRef, partId: "body", quote: "expires after ninety seconds" }],
      },
    ],
  } satisfies DecidedDecisionExtraction;
  const prepareWithResource = Effect.gen(function* () {
    const preparedConversation = yield* prepareDecisionConversation({
      ...conversation,
      references: [...references, resourceReference],
    });

    return prepareDecisionComposition(resourceExtraction, preparedConversation);
  });

  it.effect("offers a post-linked resource as a candidate of the node that cites it", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareWithResource;

      expect(prepared.projection.references[2]).toEqual({
        referenceId: "r3",
        kind: "resource",
        provider: "linear",
        objectKind: "issue",
        title: "REI-482 · Retry the sync",
        state: "In Progress",
      });
      expect(prepared.projection.governingDecision.referenceCandidates).toEqual(["r1", "r2", "r3"]);
      expect(prepared.projection.coreEvidence.evidence[0]?.referenceCandidates).toEqual(["r3"]);
      expect(JSON.stringify(prepared.projection)).not.toContain('"parts"');
    }),
  );

  it.effect("round-trips a resource segment to its stored identity and counts it", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareWithResource;
      const output = {
        title: "Retry the sync with a fresh cursor",
        summary: [
          { type: "text", text: "Retry with a fresh cursor because of ", refs: ["d", "e1"] },
          { type: "reference", referenceId: "r3" },
          { type: "text", text: ".", refs: [] },
        ],
        context: [],
      } satisfies DecisionCompositionModelOutput;
      const composition = yield* decodeGeneratedDecisionComposition(output).pipe(
        Effect.provideService(DecisionCompositionContext, prepared),
      );

      expect(composition.summary[1]).toEqual({
        type: "reference",
        kind: "resource",
        referenceId: issueRef,
      });
      expect(
        analyzeDecisionCompositionReferences({
          composition: output,
          references: prepared.projection.references,
        }),
      ).toMatchObject({ resourceSegments: 1, suppliedResourceReferences: 1, invalidSegments: 0 });
    }),
  );
});
