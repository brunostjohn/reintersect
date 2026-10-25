import type { DecisionCallReference, DecisionConversation, DecisionExtractionWire } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { decodeProvenanceAttrs } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, Schema } from "effect";
import { prepareDecisionExtraction } from "#extraction/context";
import { decodeDecisionExtraction } from "#extraction/decode";
import { DecisionExtractionWireSchema } from "#extraction/schemas";
import { createExtractionPrompt, createExtractionRepairPrompt } from "#prompts";
import { countResourceCitations } from "#rendering/citations";
import { renderDecisionDocument } from "#rendering/document";
import { decisionDocumentBlocks } from "#rendering/layout";
import { createNativeObjectReferenceResolver } from "#rendering/references";
import { decodePreparedDecisionConversation, prepareDecisionConversation } from "./index";
import { DecisionCallReferenceSchema } from "./schemas";

const callReference = {
  kind: "resource",
  provider: "reintersect",
  objectKind: "call",
  referenceId: "reintersect:call:call-1",
  identifier: "call:call-1",
  callId: "call-1",
  transcriptVersion: 2,
  label: "Capacity call",
  emoji: null,
  contextLabel: "Call",
  state: null,
  url: "https://app.reintersect.com/circles/team/conversation/post-1/call/call-1/summary",
  startedAt: "2026-09-30T10:00:00.000Z",
  endedAt: "2026-09-30T10:30:00.000Z",
  summaryContext: "The summary proposes buying more servers.",
  linkedToPost: true,
  parts: [
    {
      kind: "transcript",
      partId: "segment-7",
      author: "Dana",
      bot: false,
      text: "Batching processed 120 requests each minute.",
      url: "https://app.reintersect.com/circles/team/conversation/post-1/call/call-1/summary?pane=transcript&segment=7&transcriptVersion=2",
      createdAt: "2026-09-30T10:02:00.000Z",
      truncated: false,
      call: {
        callId: "call-1",
        transcriptVersion: 2,
        segmentId: "segment-7",
        seq: 7,
        participantId: "guest-1",
        speakerKind: "guest",
        startMs: 120_000,
        endMs: 122_000,
      },
    },
  ],
  capturedAt: "2026-09-30T11:00:00.000Z",
  coverage: "complete",
  omittedKinds: [],
  unavailableReason: null,
} satisfies DecisionCallReference;

const conversation = {
  schemaVersion: "1",
  conversationId: "post-1",
  referenceTime: "2026-09-30T11:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Capacity plan" }],
  members: [{ memberId: "member-1", displayName: "Mara" }],
  references: [callReference],
  messages: [
    {
      messageId: "post-1",
      kind: "post",
      authorMemberId: "member-1",
      parentMessageId: null,
      createdAt: "2026-09-30T10:40:00.000Z",
      content: [{ type: "text", text: "Use batching from the call." }],
    },
  ],
} satisfies DecisionConversation;

const guessedConversation = {
  ...conversation,
  references: [{ ...callReference, parts: [{ ...callReference.parts[0], probable: true }] }],
} satisfies DecisionConversation;

const callSource = {
  referenceId: "r1",
  partId: "segment-7",
  quote: "Batching processed 120 requests each minute.",
};

const memberSource = { messageId: "post-1", quote: "Use batching from the call." };

const wire = {
  outcome: "decided",
  decision: {
    statement: "Use batching.",
    contributors: [],
    sources: [memberSource, callSource],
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
      kind: "metric",
      statement: callSource.quote,
      contributors: [{ memberId: "m1", kind: "reported" }],
      sources: [callSource],
    },
  ],
  options: [
    {
      id: "option-1",
      statement: "Use batching.",
      disposition: "chosen",
      contributors: [],
      sources: [memberSource, callSource],
    },
  ],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies DecisionExtractionWire;

describe("native call reference contracts", () => {
  it.effect("indexes a captured transcript without adding its speakers to members", () =>
    Effect.gen(function* () {
      const prepared = yield* decodePreparedDecisionConversation(conversation);
      const extraction = yield* decodeDecisionExtraction(conversation, wire);

      expect(prepared.index.references.values()).toEqual([callReference]);
      expect(prepared.index.members.values()).toHaveLength(1);
      expect(extraction.outcome).toBe("decided");
      if (extraction.outcome !== "decided") return;

      expect(extraction.evidence[0]?.sources).toEqual([
        { ...callSource, referenceId: callReference.referenceId },
      ]);
      expect(extraction.evidence[0]?.contributors).toEqual([]);
      expect(extraction.actionItems).toEqual([]);
    }),
  );

  it.effect("rejects mismatched call, version and segment identities", () =>
    Effect.gen(function* () {
      const [part] = callReference.parts;
      const corruptions = [
        { ...callReference, referenceId: "reintersect:call:another-call" },
        { ...callReference, identifier: "call:another-call" },
        {
          ...callReference,
          parts: [{ ...part, call: { ...part.call, callId: "another-call" } }],
        },
        {
          ...callReference,
          parts: [{ ...part, call: { ...part.call, transcriptVersion: 1 } }],
        },
        { ...callReference, parts: [{ ...part, partId: "another-segment" }] },
      ];

      yield* Effect.forEach(corruptions, (reference) =>
        Effect.gen(function* () {
          const error = yield* prepareDecisionConversation({
            ...conversation,
            references: [reference],
          }).pipe(Effect.flip);

          expect(error.issues).toEqual([
            expect.objectContaining({ code: "conversation_invariant" }),
          ]);
        }),
      );
    }),
  );

  it("rejects native summary parts, missing metadata and invalid transcript positions", () => {
    const [part] = callReference.parts;
    const invalid = [
      { ...callReference, objectKind: "post" },
      { ...callReference, transcriptVersion: -1 },
      { ...callReference, summaryContext: "s".repeat(2001) },
      { ...callReference, parts: [{ ...part, kind: "summary" }] },
      { ...callReference, parts: [{ ...part, call: undefined }] },
      { ...callReference, parts: [{ ...part, call: { ...part.call, seq: -1 } }] },
      { ...callReference, parts: [{ ...part, call: { ...part.call, endMs: 1 } }] },
    ];

    expect(
      Array.every(invalid, (value) =>
        Either.isLeft(Schema.decodeUnknownEither(DecisionCallReferenceSchema)(value)),
      ),
    ).toBe(true);
  });

  it.effect("keeps summary context non-citable and adds call guidance only for call input", () =>
    Effect.gen(function* () {
      const prepared = prepareDecisionExtraction(yield* prepareDecisionConversation(conversation));
      const withoutCalls = prepareDecisionExtraction(
        yield* prepareDecisionConversation({ ...conversation, references: [] }),
      );
      const omitted = prepareDecisionExtraction(
        yield* prepareDecisionConversation({ ...conversation, references: [], callsOmitted: true }),
      );
      const noneOmitted = prepareDecisionExtraction(
        yield* prepareDecisionConversation({
          ...conversation,
          references: [],
          callsOmitted: false,
        }),
      );
      const repairOptions = { invalidExtraction: wire, validationIssues: [] };

      expect(prepared.modelInput.references).toEqual([
        expect.objectContaining({
          summaryContext: callReference.summaryContext,
          parts: [expect.objectContaining({ call: callReference.parts[0].call })],
        }),
      ]);
      expect(createExtractionPrompt(prepared)).toContain(
        "summaryContext is a generated reading aid",
      );
      expect(createExtractionPrompt(prepared)).toContain(
        "without repeated adoption in a post or reply",
      );
      expect(createExtractionPrompt(prepared)).toContain(
        "later corrections, reversals and qualifications supersede earlier acceptance",
      );
      expect(createExtractionRepairPrompt({ ...repairOptions, prepared })).toContain(
        "summaryContext is a generated reading aid",
      );
      expect(createExtractionPrompt(withoutCalls)).not.toContain("Native call resources");
      expect(createExtractionPrompt(omitted)).toContain("Native call resources");
      expect(omitted.modelInput.callsOmitted).toBe(true);
      expect(noneOmitted.modelInput).not.toHaveProperty("callsOmitted");
      expect(createExtractionPrompt(noneOmitted)).toBe(createExtractionPrompt(withoutCalls));
      expect(createExtractionRepairPrompt({ ...repairOptions, prepared: noneOmitted })).toBe(
        createExtractionRepairPrompt({ ...repairOptions, prepared: withoutCalls }),
      );
    }),
  );

  it.effect("names a guessed voice as probably theirs to the model and nowhere else", () =>
    Effect.gen(function* () {
      const prepared = prepareDecisionExtraction(
        yield* prepareDecisionConversation(guessedConversation),
      );
      const plain = prepareDecisionExtraction(yield* prepareDecisionConversation(conversation));

      expect(prepared.modelInput.references).toEqual([
        expect.objectContaining({
          parts: [expect.objectContaining({ author: "Dana (probably)" })],
        }),
      ]);
      expect(plain.modelInput.references).toEqual([
        expect.objectContaining({ parts: [expect.objectContaining({ author: "Dana" })] }),
      ]);
      expect(JSON.stringify(prepared.modelInput)).not.toContain('"probable"');

      const extraction = yield* decodeDecisionExtraction(guessedConversation, wire);

      if (extraction.outcome !== "decided") return yield* Effect.dieMessage("Expected a decision");

      const document = yield* renderDecisionDocument({
        conversation: guessedConversation,
        extraction,
        composition: {
          schemaVersion: "1",
          title: "Use batching",
          summary: [
            {
              type: "text",
              text: "Use batching.",
              evidence: [{ type: "decision", id: extraction.decision.id }],
            },
          ],
          context: [
            {
              title: "Measured capacity",
              content: [
                {
                  type: "text",
                  text: callSource.quote,
                  evidence: [{ type: "evidence", id: extraction.evidence[0].id }],
                },
              ],
            },
          ],
        },
      });
      const paragraph = decisionDocumentBlocks(document).context.find(
        (node) => node.type === "paragraph",
      );
      const mark = paragraph?.content?.[0]?.marks?.find((item) => item.type === "provenance");
      const decoded = Either.getOrThrow(decodeProvenanceAttrs(mark?.attrs));

      expect(decoded.sources).toContainEqual(
        expect.objectContaining({
          ref: callReference.referenceId,
          part: expect.objectContaining({ partId: "segment-7", author: "Dana" }),
        }),
      );
      expect(JSON.stringify(decoded)).not.toContain("probabl");
    }),
  );

  it.effect("accepts original member speech without repeated message adoption", () =>
    Effect.gen(function* () {
      const [part] = callReference.parts;
      const acceptanceSource = { ...callSource, quote: "Agreed, use batching." };
      const extraction = yield* decodeDecisionExtraction(
        {
          ...conversation,
          messages: [
            {
              ...conversation.messages[0],
              content: [{ type: "text", text: "The capacity plan needs a decision." }],
            },
          ],
          references: [
            {
              ...callReference,
              parts: [
                {
                  ...part,
                  text: `${acceptanceSource.quote} ${part.text}`,
                  call: { ...part.call, participantId: "member-2", speakerKind: "member" },
                },
              ],
            },
          ],
        },
        {
          ...wire,
          decision: { ...wire.decision, sources: [acceptanceSource] },
          options: [{ ...wire.options[0], sources: [acceptanceSource] }],
        },
      );

      expect(extraction.outcome).toBe("decided");
      if (extraction.outcome !== "decided") return;

      const expectedSources = [{ ...acceptanceSource, referenceId: callReference.referenceId }];

      expect(extraction.decision.sources).toEqual(expectedSources);
      expect(extraction.options[0]?.sources).toEqual(expectedSources);
      expect(extraction.decision.contributors).toEqual([]);
      expect(extraction.actionItems).toEqual([]);
    }),
  );

  it.effect("rejects governing and chosen sources without quoted human member acceptance", () =>
    Effect.gen(function* () {
      const [part] = callReference.parts;
      const variants = [
        { input: conversation, sources: [callSource] },
        { input: conversation, sources: [callSource, { ...memberSource, quote: null }] },
        {
          input: {
            ...conversation,
            references: [
              {
                ...callReference,
                parts: [
                  { ...part, bot: true, call: { ...part.call, speakerKind: "agent" as const } },
                ],
              },
            ],
          },
          sources: [callSource],
        },
        {
          input: {
            ...conversation,
            members: [{ ...conversation.members[0], kind: "app" as const }],
          },
          sources: [callSource, memberSource],
        },
      ];

      yield* Effect.forEach(variants, ({ input, sources }) =>
        Effect.gen(function* () {
          const error = yield* decodeDecisionExtraction(input, {
            ...wire,
            decision: { ...wire.decision, sources },
            options: [{ ...wire.options[0], sources }],
          }).pipe(Effect.flip);

          expect(error.issues).toEqual([
            expect.objectContaining({
              code: "extraction_invariant",
              path: ["decision", "sources"],
            }),
            expect.objectContaining({
              code: "extraction_invariant",
              path: ["options", 0, "sources"],
            }),
          ]);
        }),
      );
    }),
  );

  it.effect("rejects generated-summary quotes while accepting original call evidence", () =>
    Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, {
        ...wire,
        evidence: [
          {
            ...wire.evidence[0],
            sources: [{ ...callSource, quote: callReference.summaryContext }],
          },
        ],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        expect.objectContaining({
          code: "quote_mismatch",
          path: ["evidence", 0, "sources", 0, "quote"],
        }),
      ]);
      expect(
        Schema.is(DecisionExtractionWireSchema)({
          ...wire,
          actionItems: [
            {
              statement: "buy more servers",
              ownerMemberId: "m1",
              ownershipKind: "self_committed",
              assignedByMemberId: null,
              dueText: null,
              ownershipSources: [{ ...callSource, role: "commitment" }],
            },
          ],
        }),
      ).toBe(false);
    }),
  );

  it.effect(
    "persists speaker, segment, version, time, link and quoted excerpt through rendering",
    () =>
      Effect.gen(function* () {
        const extraction = yield* decodeDecisionExtraction(conversation, wire);

        if (extraction.outcome !== "decided")
          return yield* Effect.dieMessage("Expected a decision");

        const document = yield* renderDecisionDocument({
          conversation,
          extraction,
          composition: {
            schemaVersion: "1",
            title: "Use batching",
            summary: [
              {
                type: "text",
                text: "Use batching.",
                evidence: [{ type: "decision", id: extraction.decision.id }],
              },
            ],
            context: [
              {
                title: "Measured capacity",
                content: [
                  {
                    type: "text",
                    text: callSource.quote,
                    evidence: [{ type: "evidence", id: extraction.evidence[0].id }],
                  },
                ],
              },
            ],
          },
        });
        const paragraph = decisionDocumentBlocks(document).context.find(
          (node) => node.type === "paragraph",
        );
        const mark = paragraph?.content?.[0]?.marks?.find((item) => item.type === "provenance");
        const decoded = Either.getOrThrow(decodeProvenanceAttrs(mark?.attrs));

        expect(decoded.sources).toEqual([
          expect.objectContaining({
            kind: "resource",
            provider: "reintersect",
            ref: callReference.referenceId,
            quote: callSource.quote,
            excerpt: callReference.parts[0].text,
            part: {
              partId: "segment-7",
              kind: "transcript",
              author: "Dana",
              bot: false,
              url: callReference.parts[0].url,
              call: callReference.parts[0].call,
            },
          }),
        ]);
        expect(countResourceCitations(document)).toBe(1);
        expect(createNativeObjectReferenceResolver().render(callReference)).toEqual({
          type: "externalReference",
          attrs: {
            provider: "reintersect",
            identifier: "call:call-1",
            url: callReference.url,
            title: callReference.label,
          },
        });
      }),
  );
});
