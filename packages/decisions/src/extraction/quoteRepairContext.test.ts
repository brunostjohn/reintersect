import type { DecisionConversation, DecisionExtractionWire } from "#schemas";
import type { createQuoteRepairContext } from "./quoteRepairContext";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareDecisionConversation } from "#conversation/index";
import { createExtractionRepairPrompt } from "#prompts";
import { DecisionExtractionContext, prepareDecisionExtraction } from "./context";
import { decodePreparedDecisionExtraction } from "./decode";

const conversation = {
  schemaVersion: "1",
  conversationId: "quote-repair",
  referenceTime: "2026-09-28T12:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  resolution: { resolverMemberId: "member-1", mode: "resolve" },
  title: [{ type: "text", text: "Release" }],
  members: [{ memberId: "member-1", displayName: "Mara" }],
  messages: [
    {
      messageId: "post-1",
      kind: "post",
      authorMemberId: "member-1",
      parentMessageId: null,
      createdAt: "2026-09-28T10:00:00.000Z",
      content: [{ type: "text", text: "I'll ship in 12 days. Do not delete the archive." }],
    },
    {
      messageId: "note-1",
      kind: "resolution_note",
      authorMemberId: "member-1",
      parentMessageId: "post-1",
      createdAt: "2026-09-28T11:00:00.000Z",
      content: [{ type: "text", text: "Keep the archive for twelve months." }],
    },
  ],
  references: [
    {
      kind: "resource",
      referenceId: "linear:issue:release",
      label: "Retry timing",
      emoji: null,
      provider: "linear",
      identifier: "OPS-12",
      url: "https://linear.app/fixture/issue/OPS-12",
      contextLabel: "Operations",
      objectKind: "issue",
      state: null,
      linkedToPost: true,
      parts: [
        {
          partId: "comment-1",
          kind: "comment",
          author: "Mara",
          bot: false,
          url: "https://linear.app/fixture/issue/OPS-12#comment-1",
          text: "Retry after 12 seconds. Do not delete records.",
          truncated: false,
          createdAt: "2026-09-28T10:00:00.000Z",
        },
      ],
      coverage: "complete",
      omittedKinds: [],
      capturedAt: "2026-09-28T12:00:00.000Z",
      unavailableReason: null,
    },
  ],
} satisfies DecisionConversation;

const messageSource = { messageId: "post-1", quote: "I'll ship in 2 days." };
const resourceSource = { referenceId: "r1", partId: "comment-1", quote: "Retry after 13 seconds." };
const wire = {
  outcome: "decided",
  decision: {
    statement: "Ship in 12 days.",
    sources: [messageSource],
    contributors: [],
    category: "process",
    impactDomains: [],
    evidenceIds: ["e1"],
    goalIds: ["g1"],
  },
  goals: [
    {
      id: "g1",
      statement: "Allow retries.",
      contributors: [],
      sources: [messageSource],
      successCriteria: "Retry after 12 seconds.",
      successCriteriaSources: [resourceSource],
    },
  ],
  entities: [{ id: "entity-1", name: "Release", kind: "system", sources: [messageSource] }],
  evidence: [
    {
      id: "e1",
      kind: "requirement",
      statement: "Do not delete records.",
      contributors: [],
      sources: [resourceSource],
    },
  ],
  options: [
    {
      id: "o1",
      statement: "Delete the archive.",
      disposition: "rejected",
      contributors: [],
      sources: [messageSource],
      reasonEvidenceIds: ["e1"],
      dispositionReason: "Records must remain.",
      dispositionSources: [resourceSource],
    },
  ],
  actionItems: [
    {
      statement: "ship the release",
      ownerMemberId: "m1",
      ownershipKind: "self_committed",
      assignedByMemberId: null,
      dueText: "in 12 days",
      ownershipSources: [{ ...messageSource, role: "commitment" }],
    },
  ],
  reviewTriggers: [
    {
      kind: "condition",
      statement: "Reconsider if retry timing changes.",
      sources: [resourceSource],
    },
  ],
  unresolvedQuestions: [
    {
      id: "q1",
      statement: "How should the archive be retained?",
      contributors: [],
      sources: [{ messageId: "note-1", quote: "Keep the archive for two months." }],
    },
  ],
} satisfies DecisionExtractionWire;

const repairPrompt = Effect.fn("test.quoteRepairPrompt")(function* (
  invalidExtraction: DecisionExtractionWire,
  source: typeof conversation = conversation,
) {
  const preparedConversation = yield* prepareDecisionConversation(source);
  const prepared = prepareDecisionExtraction(preparedConversation);
  const error = yield* decodePreparedDecisionExtraction(invalidExtraction).pipe(
    Effect.provideService(DecisionExtractionContext, prepared),
    Effect.flip,
  );
  const prompt = createExtractionRepairPrompt({
    prepared,
    invalidExtraction,
    validationIssues: error.issues,
  });

  const payload: {
    previousAttempt: DecisionExtractionWire;
    quoteRepairs: ReturnType<typeof createQuoteRepairContext>;
  } = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1));
  const quoteRepairs = payload.quoteRepairs.flatMap(({ sourceText, quotes }) =>
    quotes.map((quote) => ({ ...quote, sourceText })),
  );

  return { prompt, error, payload, quoteRepairs };
});

describe("quote repair context", () => {
  it.effect(
    "pairs every failed quote location with its exact source without changing the wire",
    () =>
      Effect.gen(function* () {
        const { prompt, payload, quoteRepairs, error } = yield* repairPrompt(wire);

        expect(payload.previousAttempt).toEqual(wire);
        expect(payload.quoteRepairs).toHaveLength(3);
        expect(quoteRepairs).toHaveLength(10);
        expect(quoteRepairs).toEqual(
          expect.arrayContaining([
            {
              path: "decision.sources[0].quote",
              statement: wire.decision.statement,
              quote: messageSource.quote,
              sourceText: "Release\nI'll ship in 12 days. Do not delete the archive.",
            },
            {
              path: "entities[0].sources[0].quote",
              statement: "Release",
              quote: messageSource.quote,
              sourceText: "Release\nI'll ship in 12 days. Do not delete the archive.",
            },
            {
              path: "goals[0].successCriteriaSources[0].quote",
              statement: "Retry after 12 seconds.",
              quote: resourceSource.quote,
              sourceText: "Retry after 12 seconds. Do not delete records.",
            },
            {
              path: "options[0].dispositionSources[0].quote",
              statement: "Records must remain.",
              quote: resourceSource.quote,
              sourceText: "Retry after 12 seconds. Do not delete records.",
            },
            {
              path: "actionItems[0].ownershipSources[0].quote",
              statement: "ship the release",
              quote: messageSource.quote,
              sourceText: "Release\nI'll ship in 12 days. Do not delete the archive.",
            },
            {
              path: "unresolvedQuestions[0].sources[0].quote",
              statement: "How should the archive be retained?",
              quote: "Keep the archive for two months.",
              sourceText: "Keep the archive for twelve months.",
            },
          ]),
        );
        expect(prompt).toContain("Copy a continuous stretch");
        expect(JSON.stringify(error)).not.toContain("sourceText");
        expect(JSON.stringify(error)).not.toContain("Retry after 12 seconds");
      }),
  );

  it.effect("does not supply source text for unresolved resource parts", () =>
    Effect.gen(function* () {
      const { quoteRepairs } = yield* repairPrompt({
        ...wire,
        evidence: [{ ...wire.evidence[0], sources: [{ ...resourceSource, partId: "missing" }] }],
      });

      expect(quoteRepairs).toHaveLength(9);
      expect(quoteRepairs).not.toContainEqual(
        expect.objectContaining({ path: "evidence[0].sources[0].quote" }),
      );
    }),
  );

  it.effect(
    "keeps missing negations invalid and presents the unchanged source for correction",
    () =>
      Effect.gen(function* () {
        const { quoteRepairs, error } = yield* repairPrompt({
          ...wire,
          evidence: [
            { ...wire.evidence[0], sources: [{ ...resourceSource, quote: "Do delete records." }] },
          ],
        });

        expect(error.issues).toContainEqual({
          code: "quote_mismatch",
          path: ["evidence", 0, "sources", 0, "quote"],
          message: "Quote does not appear verbatim in its cited resource part",
        });
        expect(quoteRepairs).toContainEqual({
          path: "evidence[0].sources[0].quote",
          statement: "Do not delete records.",
          quote: "Do delete records.",
          sourceText: "Retry after 12 seconds. Do not delete records.",
        });
      }),
  );

  it.effect("windows a long source around the failed quote instead of resending all of it", () =>
    Effect.gen(function* () {
      const [resource] = conversation.references;
      const longText = `${"Earlier detail. ".repeat(1000)}Do not delete records.${" Later detail.".repeat(1000)}`;
      const { quoteRepairs } = yield* repairPrompt(
        {
          ...wire,
          evidence: [
            { ...wire.evidence[0], sources: [{ ...resourceSource, quote: "Do delete records." }] },
          ],
        },
        {
          ...conversation,
          references: [
            { ...resource, parts: [{ ...resource.parts[0], text: longText }] },
            ...conversation.references.slice(1),
          ],
        },
      );
      const repair = quoteRepairs.find(({ path }) => path === "evidence[0].sources[0].quote");

      expect(repair?.sourceText.startsWith("…")).toBe(true);
      expect(repair?.sourceText.endsWith("…")).toBe(true);
      expect(repair?.sourceText).toContain("Do not delete records.");
      expect(repair?.sourceText.length).toBeLessThan(2000);
    }),
  );
});
