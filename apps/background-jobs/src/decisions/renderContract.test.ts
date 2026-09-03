import { describe, expect, it } from "@effect/vitest";
import {
  type DecisionComposition,
  type DecisionConversation,
  type DecisionExtractionWire,
  decodeDecisionExtraction,
  renderDecisionDocument,
} from "@reintersect/decisions";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect } from "effect";
import { renderedDecisionText } from "./decisionText";

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-1",
  referenceTime: "2026-08-14T18:00:00.000Z",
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
      createdAt: "2026-08-14T17:00:00.000Z",
      content: [{ type: "text", text: "A customer found stale data before we did." }],
    },
    {
      messageId: "message-2",
      kind: "reply",
      authorMemberId: "member-2",
      parentMessageId: "message-1",
      createdAt: "2026-08-14T17:10:00.000Z",
      content: [{ type: "text", text: "I will document the replica reset process." }],
    },
  ],
} satisfies DecisionConversation;

const decisionSource = { messageId: "message-1", quote: null } as const;

const extractionWire = {
  outcome: "decided",
  decision: {
    statement: "Alert on replica lag before customers notice stale data.",
    contributors: [{ memberId: "m1", kind: "proposed" }],
    sources: [decisionSource],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [
    {
      id: "option-1",
      disposition: "rejected",
      statement: "Rely on customer reports.",
      contributors: [],
      dispositionReason: "Customers found the outage first.",
      dispositionSources: [{ messageId: "message-1", quote: null }],
      sources: [{ messageId: "message-1", quote: null }],
      reasonEvidenceIds: [],
    },
  ],
  actionItems: [
    {
      statement: "document the replica reset process",
      ownerMemberId: "m2",
      ownershipKind: "self_committed",
      assignedByMemberId: null,
      dueText: null,
      ownershipSources: [{ messageId: "message-2", quote: null, role: "commitment" }],
    },
  ],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies DecisionExtractionWire;

describe("decision render contract", () => {
  it.effect("renders documents whose mention nodes satisfy the publish-time schema", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const composition = {
        schemaVersion: "1",
        title: "Alert on replica lag before customers notice",
        summary: [
          { type: "member", memberId: "member-1" },
          {
            type: "text",
            text: " proposed alerting on replica lag.",
            evidence: [{ type: "decision", id: extraction.decision.id }],
          },
        ],
        context: [],
      } satisfies DecisionComposition;
      const rendered = yield* renderDecisionDocument({ extraction, composition, conversation });
      const decoded = yield* validateTiptapDocument({
        type: "decisions",
        document: rendered,
      });

      expect(decoded).toBeDefined();
    }),
  );

  it.effect("rejects citations whose message kind cannot be resolved", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const invalidExtraction = {
        ...extraction,
        decision: {
          ...extraction.decision,
          sources: [{ messageId: "missing-message", quote: null }],
        },
      };
      const composition = {
        schemaVersion: "1",
        title: "Alert on replica lag before customers notice",
        summary: [
          {
            type: "text",
            text: "Alert on replica lag.",
            evidence: [{ type: "decision", id: extraction.decision.id }],
          },
        ],
        context: [],
      } satisfies DecisionComposition;
      const error = yield* renderDecisionDocument({
        extraction: invalidExtraction,
        composition,
        conversation,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "DecisionReferenceError",
        issue: {
          code: "unknown_reference",
          path: ["summary", 0, "evidence", 0, "sources", 0, "messageId"],
          message: "Unknown reference",
        },
      });
    }),
  );

  it.effect("rejects missing action ownership sources at their render use site", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const invalidExtraction = {
        ...extraction,
        actionItems: [
          {
            ...extraction.actionItems[0],
            ownershipSources: [
              { messageId: "missing-message", quote: null, role: "commitment" as const },
            ],
          },
        ],
      };
      const composition = {
        schemaVersion: "1",
        title: "Alert on replica lag before customers notice",
        summary: [{ type: "text", text: "Alert on replica lag.", evidence: [] }],
        context: [],
      } satisfies DecisionComposition;
      const error = yield* renderDecisionDocument({
        extraction: invalidExtraction,
        composition,
        conversation,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "DecisionReferenceError",
        issue: {
          code: "unknown_reference",
          path: ["actionItems", 0, "ownershipSources", 0, "messageId"],
          message: "Unknown reference",
        },
      });
    }),
  );

  it.effect("rejects missing rendered disposition sources at their render use site", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const invalidExtraction = {
        ...extraction,
        options: Array.map(extraction.options, (option) =>
          !("dispositionReason" in option) || option.dispositionReason === null
            ? option
            : {
                ...option,
                dispositionSources: [{ messageId: "missing-message", quote: null }],
              },
        ),
      };
      const composition = {
        schemaVersion: "1",
        title: "Alert on replica lag before customers notice",
        summary: [{ type: "text", text: "Alert on replica lag.", evidence: [] }],
        context: [],
      } satisfies DecisionComposition;
      const error = yield* renderDecisionDocument({
        extraction: invalidExtraction,
        composition,
        conversation,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "DecisionReferenceError",
        issue: {
          code: "unknown_reference",
          path: ["options", 0, "dispositionSources", 0, "messageId"],
          message: "Unknown reference",
        },
      });
    }),
  );

  it.effect("derives searchable text from the rendered document", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const composition = {
        schemaVersion: "1",
        title: "Alert on replica lag before customers notice",
        summary: [
          { type: "member", memberId: "member-1" },
          {
            type: "text",
            text: " proposed alerting on replica lag.",
            evidence: [{ type: "decision", id: extraction.decision.id }],
          },
        ],
        context: [
          {
            title: "Missing signal",
            content: [
              { type: "member", memberId: "member-1" },
              {
                type: "text",
                text: " identified replica staleness as the missing signal.",
                evidence: [{ type: "decision", id: extraction.decision.id }],
              },
            ],
          },
        ],
      } satisfies DecisionComposition;
      const rendered = yield* renderDecisionDocument({ extraction, composition, conversation });
      const { contextText, documentText, summaryText } = yield* renderedDecisionText(rendered);

      expect(documentText).toContain("@Fabia proposed alerting on replica lag.");
      expect(documentText).toContain("@Bruno will document the replica reset process");
      expect(documentText).toContain("Context");
      expect(documentText).toContain("Missing signal");
      expect(documentText).toContain(
        "Rejected Rely on customer reports. Customers found the outage first.",
      );
      expect(documentText).not.toMatch(/\n{3,}/);

      expect(summaryText).toBe("@Fabia proposed alerting on replica lag.");
      expect(contextText).toContain("Missing signal");
      expect(contextText).toContain("Fabia identified replica staleness as the missing signal.");
      expect(contextText).toContain(
        "Rejected Rely on customer reports. Customers found the outage first.",
      );
      expect(contextText).not.toContain("will document the replica reset process");
    }),
  );

  it.effect("keeps alternatives in the context when the composition carries no sections", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const composition = {
        schemaVersion: "1",
        title: "Alert on replica lag before customers notice",
        summary: [
          { type: "member", memberId: "member-1" },
          {
            type: "text",
            text: " proposed alerting on replica lag.",
            evidence: [{ type: "decision", id: extraction.decision.id }],
          },
        ],
        context: [],
      } satisfies DecisionComposition;
      const rendered = yield* renderDecisionDocument({ extraction, composition, conversation });
      const { contextText, summaryText } = yield* renderedDecisionText(rendered);

      expect(summaryText).toBe("@Fabia proposed alerting on replica lag.");
      expect(contextText).toContain(
        "Rejected Rely on customer reports. Customers found the outage first.",
      );
    }),
  );
});
