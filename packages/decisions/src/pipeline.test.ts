import type { JSONContent } from "@tiptap/core";
import type { DecisionValidationIssue } from "#shared/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, JSONSchema, Schema } from "effect";
import { DecisionCompositionContext, prepareDecisionComposition } from "#composition/context";
import { decodeDecisionComposition } from "#composition/validation";
import { prepareDecisionConversation } from "#conversation/index";
import { decodeDecisionExtraction } from "#extraction/decode";
import { renderDecisionDocument } from "#rendering/document";
import {
  type DecidedDecisionExtraction,
  type DecisionComposition,
  type DecisionCompositionWire,
  DecisionCompositionWireSchema,
  type DecisionConversation,
  DecisionConversationSchema,
  DecisionExtractionModelResponseSchema,
  DecisionExtractionSchema,
  type DecisionExtractionWire,
  DecisionExtractionWireSchema,
} from "#schemas";
import { describeDecisionValidationIssues } from "#shared/validation";
import { createCompositionPrompt } from "./prompts";

const decodeComposition = Effect.fn("test.decodeComposition")(function* (
  extraction: DecidedDecisionExtraction,
  wire: DecisionCompositionWire,
) {
  const prepared = prepareDecisionComposition(extraction);

  return yield* decodeDecisionComposition(wire).pipe(
    Effect.provideService(DecisionCompositionContext, prepared),
  );
});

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
      content: [
        {
          type: "text",
          text: "A customer found stale data before we did. Replica lag stayed high for two minutes.",
        },
      ],
    },
    {
      messageId: "message-2",
      kind: "reply",
      authorMemberId: "member-2",
      parentMessageId: "message-1",
      createdAt: "2026-08-13T17:15:00.000Z",
      content: [{ type: "text", text: "I will document the replica reset process." }],
    },
    {
      messageId: "message-3",
      kind: "reply",
      authorMemberId: "member-1",
      parentMessageId: "message-1",
      createdAt: "2026-08-13T17:20:00.000Z",
      content: [{ type: "text", text: "Bruno, update the incident guide." }],
    },
    {
      messageId: "message-4",
      kind: "reply",
      authorMemberId: "member-1",
      parentMessageId: "message-1",
      createdAt: "2026-08-13T17:25:00.000Z",
      content: [{ type: "text", text: "Bruno, can you add the support response?" }],
    },
    {
      messageId: "message-5",
      kind: "reply",
      authorMemberId: "member-2",
      parentMessageId: "message-1",
      createdAt: "2026-08-13T17:30:00.000Z",
      content: [{ type: "text", text: "Yep, I will add the support response." }],
    },
  ],
} satisfies DecisionConversation;

const decisionSource = { messageId: "message-1", quote: null } as const;
const incidentSource = {
  messageId: "message-1",
  quote: "A customer found stale data before we did.",
} as const;
const requirementSource = {
  messageId: "message-1",
  quote: "Replica lag stayed high for two minutes.",
} as const;

const resolutionNoteMessage = {
  messageId: "decision-1",
  kind: "resolution_note",
  authorMemberId: "member-1",
  parentMessageId: "message-1",
  createdAt: "2026-08-13T17:45:00.000Z",
  content: [{ type: "text", text: "Ship after the status page is live." }],
} satisfies DecisionConversation["messages"][number];

const preparedConversationIssues = (input: unknown) =>
  Effect.gen(function* () {
    const decoded = yield* Schema.decodeUnknown(DecisionConversationSchema)(input);
    const error = yield* prepareDecisionConversation(decoded).pipe(Effect.flip);
    return error.issues;
  });

const expectIssue = (
  issues: readonly DecisionValidationIssue[],
  expected: Pick<DecisionValidationIssue, "code" | "path" | "message">,
) => expect(issues).toContainEqual(expect.objectContaining(expected));

const extractionWire = {
  outcome: "decided",
  decision: {
    statement: "Monitor replica lag and alert before customers find stale data.",
    contributors: [{ memberId: "m1", kind: "proposed" }],
    sources: [decisionSource],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: ["evidence-1", "evidence-2"],
    goalIds: [],
  },
  goals: [],
  entities: [
    {
      id: "entity-1",
      name: "the replica",
      kind: "system",
      sources: [{ messageId: "message-1", quote: null }],
    },
  ],
  evidence: [
    {
      id: "evidence-1",
      kind: "incident",
      statement: "A customer found stale data before the team did.",
      contributors: [{ memberId: "m1", kind: "reported" }],
      sources: [incidentSource],
    },
    {
      id: "evidence-2",
      kind: "requirement",
      statement: "Replica drift must be detected before customers report it.",
      contributors: [{ memberId: "m1", kind: "raised" }],
      sources: [requirementSource],
    },
  ],
  options: [
    {
      id: "option-1",
      disposition: "chosen",
      statement: "Alert on sustained replica lag.",
      contributors: [{ memberId: "m1", kind: "proposed" }],
      sources: [decisionSource],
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
  reviewTriggers: [
    {
      kind: "condition",
      statement: "median time-to-first-reply crosses 90 minutes",
      sources: [{ messageId: "message-1", quote: null }],
    },
  ],
  unresolvedQuestions: [],
} satisfies DecisionExtractionWire;

describe("decision pipeline contracts", () => {
  it("wraps the discriminated extraction in a provider-compatible object", () => {
    const providerSchema = JSONSchema.make(DecisionExtractionModelResponseSchema);

    expect(providerSchema).toMatchObject({
      type: "object",
      required: ["extraction"],
      properties: { extraction: { $ref: "#/$defs/DecisionExtractionModelResponse" } },
    });
    const serialized = JSON.stringify(providerSchema);

    expect(serialized).toContain(
      '"disposition":{"type":"string","enum":["chosen","rejected","superseded","deferred"]}',
    );
    expect(serialized).not.toContain('"maxItems":0');
  });

  it("decodes provider-compatible chosen options into the strict domain shape", () => {
    const decoded = Schema.decodeUnknownSync(DecisionExtractionModelResponseSchema)({
      extraction: {
        ...extractionWire,
        options: [
          {
            ...extractionWire.options[0],
            reasonEvidenceIds: [],
            dispositionReason: null,
            dispositionSources: [],
          },
        ],
      },
    });

    if (decoded.extraction.outcome === "insufficient") return;

    expect(decoded.extraction.options[0]).toEqual(extractionWire.options[0]);
  });

  for (const mismatch of [
    {
      dispositionReason: "The team rejected it.",
      dispositionSources: [],
      path: "dispositionSources",
    },
    {
      dispositionReason: null,
      dispositionSources: [{ messageId: "message-1", quote: null }],
      path: "dispositionReason",
    },
  ]) {
    it.effect(`validates inconsistent ${mismatch.path} after decoding the model response`, () =>
      Effect.gen(function* () {
        const option = {
          ...extractionWire.options[0],
          disposition: "rejected" as const,
          reasonEvidenceIds: [],
          dispositionReason: mismatch.dispositionReason,
          dispositionSources: mismatch.dispositionSources,
        };
        const decoded = yield* Schema.decodeUnknown(DecisionExtractionModelResponseSchema)({
          extraction: { ...extractionWire, options: [option] },
        });
        const error = yield* decodeDecisionExtraction(conversation, decoded.extraction).pipe(
          Effect.flip,
        );

        expect(error.issues).toContainEqual(
          expect.objectContaining({
            code: "extraction_invariant",
            path: ["options", 0, mismatch.path],
          }),
        );
        const valid = yield* decodeDecisionExtraction(conversation, extractionWire);
        if (valid.outcome !== "decided") throw new Error("Expected a decision");

        const invalidDomain = {
          ...valid,
          options: [
            {
              ...valid.options[0],
              dispositionReason: mismatch.dispositionReason,
              dispositionSources: mismatch.dispositionSources,
              disposition: "rejected",
              reasonEvidenceIds: [],
            },
          ],
        };

        expect(Schema.decodeUnknownEither(DecisionExtractionSchema)(invalidDomain)._tag).toBe(
          "Left",
        );
      }),
    );
  }

  it("rejects disposition details on a chosen option", () => {
    const invalid = {
      ...extractionWire,
      options: [
        {
          ...extractionWire.options[0],
          dispositionReason: "The team chose it.",
          dispositionSources: [{ messageId: "message-1", quote: null }],
        },
      ],
    };

    expect(Schema.decodeUnknownEither(DecisionExtractionWireSchema)(invalid)._tag).toBe("Left");
  });

  it.effect("rejects dangling member references in synthetic conversations", () =>
    Effect.gen(function* () {
      const invalidConversation = {
        ...conversation,
        messages: [{ ...conversation.messages[0], authorMemberId: "missing-member" }],
      };

      expect(Schema.decodeUnknownEither(DecisionConversationSchema)(invalidConversation)._tag).toBe(
        "Right",
      );
      const issues = yield* preparedConversationIssues(invalidConversation);

      expectIssue(issues, {
        code: "unknown_reference",
        path: ["messages", 0, "authorMemberId"],
        message: "Unknown member reference",
      });
    }),
  );

  it("rejects the obsolete nested resolution note representation", () => {
    const invalidConversation = {
      ...conversation,
      resolution: {
        resolverMemberId: "member-1",
        mode: "resolve",
        note: {
          id: "decision-1",
          content: [{ type: "text", text: "Ship after the status page is live." }],
        },
      },
    };

    expect(Schema.decodeUnknownEither(DecisionConversationSchema)(invalidConversation)._tag).toBe(
      "Left",
    );
  });

  it("rejects a resolution without a resolver", () => {
    const invalidConversation = {
      ...conversation,
      resolution: { resolverMemberId: null, mode: "resolve" },
    };

    expect(Schema.decodeUnknownEither(DecisionConversationSchema)(invalidConversation)._tag).toBe(
      "Left",
    );
  });

  it.effect("rejects more than one resolution note", () =>
    Effect.gen(function* () {
      const issues = yield* preparedConversationIssues({
        ...conversation,
        resolution: { resolverMemberId: "member-1", mode: "resolve" },
        messages: [
          ...conversation.messages,
          resolutionNoteMessage,
          { ...resolutionNoteMessage, messageId: "decision-2" },
        ],
      });

      expectIssue(issues, {
        code: "conversation_invariant",
        path: ["messages"],
        message: "A conversation can contain at most one resolution note",
      });
    }),
  );

  it.effect("rejects a resolution note without resolution context", () =>
    Effect.gen(function* () {
      const issues = yield* preparedConversationIssues({
        ...conversation,
        messages: [...conversation.messages, resolutionNoteMessage],
      });

      expectIssue(issues, {
        code: "conversation_invariant",
        path: ["messages"],
        message: "A resolution note requires resolution context",
      });
    }),
  );

  it.effect("rejects a resolution note that does not reference the root post", () =>
    Effect.gen(function* () {
      const issues = yield* preparedConversationIssues({
        ...conversation,
        resolution: { resolverMemberId: "member-1", mode: "resolve" },
        messages: [
          ...conversation.messages,
          { ...resolutionNoteMessage, parentMessageId: "message-2" },
        ],
      });

      expectIssue(issues, {
        code: "conversation_invariant",
        path: ["messages", 5, "parentMessageId"],
        message: "A resolution note must reference the root post",
      });
    }),
  );

  it.effect("rejects a resolution note not authored by the resolver", () =>
    Effect.gen(function* () {
      const invalidConversation = {
        ...conversation,
        resolution: { resolverMemberId: "member-1", mode: "resolve" as const },
        messages: [
          ...conversation.messages,
          { ...resolutionNoteMessage, authorMemberId: "member-2" },
        ],
      };

      const issues = yield* preparedConversationIssues(invalidConversation);

      expectIssue(issues, {
        code: "conversation_invariant",
        path: ["messages", 5, "authorMemberId"],
        message: "A resolution note must be authored by the resolver",
      });
    }),
  );

  it.effect("rejects unvalidated conversations at the decode boundary", () =>
    Effect.gen(function* () {
      const invalidConversation = {
        ...conversation,
        messages: conversation.messages.map((message) => ({
          ...message,
          authorMemberId: "missing-member",
        })),
      };

      const error = yield* decodeDecisionExtraction(invalidConversation, extractionWire).pipe(
        Effect.flip,
      );

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "messages[0].authorMemberId: Unknown member reference",
      );
    }),
  );

  it.effect("enforces extraction invariants when decoding stored checkpoints", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const duplicated = {
        ...extraction,
        evidence: [...extraction.evidence, ...extraction.evidence],
      };
      const error = yield* Schema.decodeUnknown(DecisionExtractionSchema)(duplicated).pipe(
        Effect.flip,
      );

      expect(String(error)).toContain("Item IDs must be unique");
    }),
  );

  it.effect("accepts above-wire-cap collections in the domain schema", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const [item] = extraction.evidence;
      if (item === undefined) return;

      const expanded = {
        ...extraction,
        evidence: [
          ...extraction.evidence,
          ...Array.from({ length: 11 - extraction.evidence.length }, (_, index) => ({
            ...item,
            id: `padding-evidence-${index + 1}`,
          })),
        ],
      };
      const decoded = yield* Schema.decodeUnknown(DecisionExtractionSchema)(expanded);

      expect(decoded.outcome).toBe("decided");
      if (decoded.outcome === "decided") {
        expect(decoded.evidence).toHaveLength(11);
      }
    }),
  );

  it.effect("rejects source references outside the conversation", () => {
    const invalid = {
      ...extractionWire,
      decision: {
        ...extractionWire.decision,
        sources: [{ messageId: "missing-message", quote: null }],
      },
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues).toHaveLength(1);
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "decision.sources[0].messageId: Unknown message reference",
      );
    });
  });

  it.effect("preserves source and quote issue ordering across grounded fields", () => {
    const invalid = {
      ...extractionWire,
      decision: {
        ...extractionWire.decision,
        sources: [
          { messageId: "missing-message", quote: "not in any message" },
          { messageId: "message-1", quote: "not in this message" },
        ],
      },
      evidence: [
        extractionWire.evidence[0],
        {
          ...extractionWire.evidence[1],
          sources: [{ messageId: "message-1", quote: "also not in this message" }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["decision", "sources", 0, "messageId"],
          message: "Unknown message reference",
        },
        {
          code: "quote_mismatch",
          path: ["decision", "sources", 1, "quote"],
          message: "Quote does not appear verbatim in its cited message",
        },
        {
          code: "quote_mismatch",
          path: ["evidence", 1, "sources", 0, "quote"],
          message: "Quote does not appear verbatim in its cited message",
        },
      ]);
    });
  });

  it.effect("collects every deterministic issue for one semantic repair", () => {
    const invalid = {
      ...extractionWire,
      decision: {
        ...extractionWire.decision,
        sources: [{ messageId: "missing-message", quote: null }],
      },
      actionItems: [
        {
          statement: "add the support response",
          ownerMemberId: "m2",
          ownershipKind: "requested_and_accepted",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [{ messageId: "message-4", quote: null, role: "request" }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues).toHaveLength(2);
      expect(describeDecisionValidationIssues(error.issues)).toContain("decision.sources");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "actionItems[0].ownershipSources",
      );
    });
  });

  it.effect("rejects decision links to unknown evidence", () => {
    const invalid = {
      ...extractionWire,
      decision: { ...extractionWire.decision, evidenceIds: ["missing-evidence"] },
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "decision.evidenceIds[0]: Unknown reference",
      );
    });
  });

  it.effect("rejects unknown member handles with handle-scoped repair messages", () => {
    const invalid = {
      ...extractionWire,
      decision: {
        ...extractionWire.decision,
        contributors: [{ memberId: "m7", kind: "proposed" }],
      },
      actionItems: [{ ...extractionWire.actionItems[0], ownerMemberId: "member-2" }],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expectIssue(error.issues, {
        code: "unknown_reference",
        path: ["decision", "contributors", 0, "memberId"],
        message: 'Unknown member handle "m7". Valid member handles are m1 through m2.',
      });
      expectIssue(error.issues, {
        code: "unknown_reference",
        path: ["actionItems", 0, "ownerMemberId"],
        message:
          "Unknown member reference outside the member handle namespace. Valid member handles are m1 through m2.",
      });
      expect(describeDecisionValidationIssues(error.issues)).not.toContain("member-2");
    });
  });

  const goalWire = {
    ...extractionWire,
    decision: { ...extractionWire.decision, goalIds: ["goal-1"] },
    goals: [
      {
        id: "goal-1",
        statement: "Detect replica drift before a customer does.",
        contributors: [{ memberId: "m1", kind: "proposed" }],
        sources: [decisionSource],
        successCriteria: null,
        successCriteriaSources: null,
      },
    ],
  } satisfies DecisionExtractionWire;

  it.effect("replaces every wire node id with a distinct opaque stored id", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, goalWire);
      if (extraction.outcome === "insufficient") return;

      const storedIds = [
        extraction.decision.id,
        ...extraction.goals.map((item) => item.id),
        ...extraction.entities.map((item) => item.id),
        ...extraction.evidence.map((item) => item.id),
        ...extraction.options.map((item) => item.id),
        ...extraction.actionItems.map((item) => item.id),
        ...extraction.reviewTriggers.map((item) => item.id),
      ];
      const wireIds = [
        "decision",
        "goal-1",
        "entity-1",
        "evidence-1",
        "evidence-2",
        "option-1",
        "action-item-1",
        "review-trigger-1",
      ];

      expect(storedIds).toHaveLength(8);
      expect(storedIds.filter((id) => wireIds.includes(id))).toEqual([]);
      expect(new Set(storedIds).size).toBe(storedIds.length);
    }),
  );

  it.effect("rewrites decision and option references onto the stored ids", () =>
    Effect.gen(function* () {
      const withAlternative = {
        ...goalWire,
        options: [
          ...goalWire.options,
          {
            id: "option-2",
            disposition: "rejected",
            statement: "Rely on customer reports for stale replicas.",
            contributors: [{ memberId: "m1", kind: "proposed" }],
            dispositionReason: "Customers found the outage before the team did.",
            dispositionSources: [decisionSource],
            sources: [decisionSource],
            reasonEvidenceIds: ["evidence-1", "evidence-2"],
          },
        ],
      } satisfies DecisionExtractionWire;
      const extraction = yield* decodeDecisionExtraction(conversation, withAlternative);
      if (extraction.outcome === "insufficient") return;

      const evidenceIds = extraction.evidence.map((item) => item.id);
      const goalIds = extraction.goals.map((item) => item.id);
      const alternative = extraction.options.find((option) => option.disposition !== "chosen");

      expect(extraction.decision.evidenceIds).toEqual(evidenceIds);
      expect(extraction.decision.goalIds).toEqual(goalIds);
      expect(alternative?.reasonEvidenceIds).toEqual(evidenceIds);
    }),
  );

  it.effect("assigns fresh ids on every decode of the same wire", () =>
    Effect.gen(function* () {
      const first = yield* decodeDecisionExtraction(conversation, goalWire);
      const second = yield* decodeDecisionExtraction(conversation, goalWire);
      if (first.outcome === "insufficient" || second.outcome === "insufficient") return;

      expect(second.decision.id).not.toBe(first.decision.id);
      expect(second.evidence.map((item) => item.id)).not.toEqual(
        first.evidence.map((item) => item.id),
      );
      expect(second.decision.evidenceIds).toEqual(second.evidence.map((item) => item.id));
    }),
  );

  it.effect("keeps a wire reference to a missing node failing validation", () => {
    const invalid = {
      ...goalWire,
      decision: { ...goalWire.decision, goalIds: ["goal-404"] },
      options: [
        {
          id: "option-2",
          disposition: "deferred",
          statement: "Replace the replica reset automation.",
          contributors: [{ memberId: "m1", kind: "proposed" }],
          dispositionReason: null,
          dispositionSources: [],
          sources: [decisionSource],
          reasonEvidenceIds: ["evidence-404"],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "decision.goalIds[0]: Unknown reference",
      );
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "options[0].reasonEvidenceIds[0]: Unknown reference",
      );
    });
  });

  it.effect("rejects an evidence quote absent from its cited message", () => {
    const invalid = {
      ...extractionWire,
      evidence: [
        extractionWire.evidence[0],
        {
          ...extractionWire.evidence[1],
          sources: [{ messageId: "message-2", quote: "Replica lag stayed high for two minutes." }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "evidence[1].sources[0].quote: Quote does not appear verbatim in its cited message",
      );
    });
  });

  const titledConversation = {
    ...conversation,
    title: [{ type: "text" as const, text: "Catching replica drift early" }],
  };

  it.effect("accepts a quote of the authored title citing the root post", () => {
    const titled = {
      ...extractionWire,
      entities: [
        {
          ...extractionWire.entities[0],
          sources: [{ messageId: "message-1", quote: "Catching replica drift early" }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const decoded = yield* decodeDecisionExtraction(titledConversation, titled);

      expect(decoded.outcome).toBe("decided");
    });
  });

  it.effect("rejects a title quote citing a reply instead of the root post", () => {
    const invalid = {
      ...extractionWire,
      entities: [
        {
          ...extractionWire.entities[0],
          sources: [{ messageId: "message-2", quote: "Catching replica drift early" }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(titledConversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "entities[0].sources[0].quote: Quote does not appear verbatim in its cited message",
      );
    });
  });

  it.effect("rejects an entity quote absent from its cited message", () => {
    const invalid = {
      ...extractionWire,
      entities: [
        {
          ...extractionWire.entities[0],
          sources: [{ messageId: "message-2", quote: "Replica lag stayed high for two minutes." }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "entities[0].sources[0].quote: Quote does not appear verbatim in its cited message",
      );
    });
  });

  it.effect("drops a contributor who authored none of the node sources", () => {
    const invalid = {
      ...extractionWire,
      decision: {
        ...extractionWire.decision,
        contributors: [{ memberId: "m2", kind: "proposed" }],
      },
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const result = yield* decodeDecisionExtraction(conversation, invalid);

      expect(result.outcome).toBe("decided");
      if (result.outcome !== "decided") return;
      expect(result.decision.contributors).toEqual([]);
    });
  });

  it.effect("validates a settled direct assignment", () => {
    const directAssignment = {
      ...extractionWire,
      actionItems: [
        {
          statement: "update the incident guide",
          ownerMemberId: "m2",
          ownershipKind: "directly_assigned",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [{ messageId: "message-3", quote: null, role: "assignment" }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const result = yield* decodeDecisionExtraction(conversation, directAssignment);

      if (result.outcome === "insufficient") return;
      expect(result.actionItems[0]).toMatchObject({
        ownerMemberId: "member-2",
        ownershipKind: "directly_assigned",
        assignedByMemberId: "member-1",
      });
    });
  });

  it.effect("validates an ownership quote spanning a person mention", () => {
    const mentionConversation = {
      ...conversation,
      messages: conversation.messages.map((message) =>
        message.messageId === "message-3"
          ? {
              ...message,
              content: [
                { type: "personMention", memberId: "member-2" },
                { type: "text", text: ", update the incident guide." },
              ],
            }
          : message,
      ),
    } satisfies DecisionConversation;
    const directAssignment = {
      ...extractionWire,
      actionItems: [
        {
          statement: "update the incident guide",
          ownerMemberId: "m2",
          ownershipKind: "directly_assigned",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [
            {
              messageId: "message-3",
              quote: "@Bruno, update the incident guide.",
              role: "assignment",
            },
          ],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const result = yield* decodeDecisionExtraction(mentionConversation, directAssignment);

      if (result.outcome === "insufficient") return;
      expect(result.actionItems[0]?.ownershipSources[0]?.quote).toBe(
        "@Bruno, update the incident guide.",
      );
    });
  });

  it.effect("rejects a direct-assignment confirmation not authored by the owner", () => {
    const invalid = {
      ...extractionWire,
      actionItems: [
        {
          statement: "update the incident guide",
          ownerMemberId: "m2",
          ownershipKind: "directly_assigned",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [
            { messageId: "message-3", quote: null, role: "assignment" },
            { messageId: "message-1", quote: null, role: "confirmation" },
          ],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "directly_assigned ownership source roles and authors must match the ownership kind",
      );
    });
  });

  it.effect("rejects ownership source roles from a different ownership kind", () => {
    const invalid = {
      ...extractionWire,
      actionItems: [
        {
          statement: "update the incident guide",
          ownerMemberId: "m2",
          ownershipKind: "directly_assigned",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [
            { messageId: "message-3", quote: null, role: "assignment" },
            { messageId: "message-2", quote: null, role: "commitment" },
          ],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "directly_assigned ownership source roles and authors must match the ownership kind",
      );
    });
  });

  it.effect("rejects self-committed work without an owner-authored source", () => {
    const invalid = {
      ...extractionWire,
      actionItems: [
        {
          statement: "update the incident guide",
          ownerMemberId: "m2",
          ownershipKind: "self_committed",
          assignedByMemberId: null,
          dueText: null,
          ownershipSources: [{ messageId: "message-3", quote: null, role: "commitment" }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "actionItems[0].ownershipKind",
      );
    });
  });

  it.effect("validates request-and-acceptance ownership", () => {
    const acceptedRequest = {
      ...extractionWire,
      actionItems: [
        {
          statement: "add the support response",
          ownerMemberId: "m2",
          ownershipKind: "requested_and_accepted",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [
            { messageId: "message-4", quote: null, role: "request" },
            { messageId: "message-5", quote: null, role: "acceptance" },
          ],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const result = yield* decodeDecisionExtraction(conversation, acceptedRequest);

      if (result.outcome === "insufficient") return;
      expect(result.actionItems[0]?.ownerMemberId).toBe("member-2");
    });
  });

  it.effect("rejects a request that the proposed owner never accepted", () => {
    const unansweredRequest = {
      ...extractionWire,
      actionItems: [
        {
          statement: "add the support response",
          ownerMemberId: "m2",
          ownershipKind: "requested_and_accepted",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [{ messageId: "message-4", quote: null, role: "request" }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, unansweredRequest).pipe(
        Effect.flip,
      );

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "actionItems[0].ownershipSources",
      );
    });
  });

  it.effect("rejects an acceptance that predates the request", () => {
    const prematureAcceptance = {
      ...extractionWire,
      actionItems: [
        {
          statement: "add the support response",
          ownerMemberId: "m2",
          ownershipKind: "requested_and_accepted",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [
            { messageId: "message-2", quote: null, role: "acceptance" },
            { messageId: "message-4", quote: null, role: "request" },
          ],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(conversation, prematureAcceptance).pipe(
        Effect.flip,
      );

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "Requested work requires the owner's acceptance after the request",
      );
    });
  });

  it.effect("compares request and acceptance timestamps as instants across offsets", () => {
    const offsetConversation = {
      ...conversation,
      messages: conversation.messages.map((message) => {
        if (message.messageId === "message-4") {
          return { ...message, createdAt: "2026-08-13T10:00:00-05:00" };
        }
        if (message.messageId === "message-5") {
          return { ...message, createdAt: "2026-08-13T14:00:00.000Z" };
        }
        return message;
      }),
    } satisfies DecisionConversation;
    const prematureAcceptance = {
      ...extractionWire,
      actionItems: [
        {
          statement: "add the support response",
          ownerMemberId: "m2",
          ownershipKind: "requested_and_accepted",
          assignedByMemberId: "m1",
          dueText: null,
          ownershipSources: [
            { messageId: "message-4", quote: null, role: "request" },
            { messageId: "message-5", quote: null, role: "acceptance" },
          ],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(offsetConversation, prematureAcceptance).pipe(
        Effect.flip,
      );

      expect(error._tag).toBe("DecisionValidationError");
      expect(describeDecisionValidationIssues(error.issues)).toContain(
        "Requested work requires the owner's acceptance after the request",
      );
    });
  });

  it.effect(
    "anchors relative deadlines to the deadline evidence, not the ownership sources",
    () => {
      const deadline = {
        ...extractionWire,
        actionItems: [
          {
            ...extractionWire.actionItems[0],
            ownershipSources: [{ messageId: "message-2", quote: null, role: "commitment" }],
            dueText: "tomorrow",
          },
        ],
      } satisfies DecisionExtractionWire;

      return Effect.gen(function* () {
        const result = yield* decodeDecisionExtraction(conversation, deadline);

        if (result.outcome === "insufficient") return;
        expect(result.actionItems[0]).toMatchObject({
          dueText: "tomorrow",
        });
      });
    },
  );

  it.effect("derives related members from contributors and action ownership", () =>
    Effect.gen(function* () {
      const result = yield* decodeDecisionExtraction(conversation, extractionWire);

      if (result.outcome === "insufficient") return;
      expect(result.relatedMembers).toEqual([
        {
          memberId: "member-1",
          role: "contributor",
          sourceMessageIds: ["message-1"],
        },
        {
          memberId: "member-2",
          role: "action_owner",
          sourceMessageIds: ["message-2"],
        },
      ]);
    }),
  );

  it.effect("labels decision references while keeping actions and rendered options out", () => {
    const expanded = {
      ...extractionWire,
      evidence: [
        ...extractionWire.evidence,
        {
          id: "evidence-3",
          kind: "metric",
          statement: "An unreferenced metric should stay private.",
          contributors: [],
          sources: [{ messageId: "message-1", quote: null }],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, expanded);
      if (extraction.outcome === "insufficient") return;

      const prepared = prepareDecisionComposition(extraction);
      const prompt = createCompositionPrompt(prepared);
      const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1));

      expect(payload).toEqual(prepared.projection);
      expect(payload.coreEvidence.evidence).toContainEqual(
        expect.objectContaining({
          statement: "A customer found stale data before the team did.",
        }),
      );
      expect(payload.optionalContext).toContainEqual(
        expect.objectContaining({
          statement: "An unreferenced metric should stay private.",
        }),
      );
      expect(payload.alternatives).toEqual([]);
      expect(payload).not.toHaveProperty("actionItems");
      expect(JSON.stringify(payload)).not.toContain(incidentSource.messageId);
      expect(JSON.stringify(payload)).not.toContain("sources");
    });
  });

  it.effect("accepts evidence references that name nodes in the projection", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const composition = yield* decodeComposition(extraction, {
        title: "Alert on replica lag",
        summary: [
          {
            type: "text",
            text: "A customer found stale data first, so sustained lag now pages the on-call.",
            evidence: [
              { type: "evidence", id: extraction.evidence[0]?.id ?? "" },
              { type: "decision", id: extraction.decision.id },
            ],
          },
        ],
        context: [],
      });

      expect(composition.summary).toHaveLength(1);
    }),
  );

  it.effect("rejects an evidence reference that names no supplied node", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const error = yield* decodeComposition(extraction, {
        title: "Alert on replica lag",
        summary: [
          {
            type: "text",
            text: "Sustained lag now pages the on-call.",
            evidence: [{ type: "evidence", id: "evidence-404" }],
          },
        ],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 0, "evidence", 0],
          message: "Unknown reference",
        },
      ]);
      expect(JSON.stringify(error)).not.toContain("evidence-404");
    }),
  );

  it.effect("rejects a reference whose declared type does not match the node", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const error = yield* decodeComposition(extraction, {
        title: "Alert on replica lag",
        summary: [
          {
            type: "text",
            text: "Sustained lag now pages the on-call.",
            evidence: [{ type: "goal", id: extraction.evidence[0]?.id ?? "" }],
          },
        ],
        context: [],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["summary", 0, "evidence", 0],
          message: "Unknown reference",
        },
      ]);
    }),
  );

  it.effect("renders member segments and owned actions without deadlines", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;
      const evidenceId = extraction.evidence[0]?.id ?? "";

      const composition = {
        schemaVersion: "1",
        title: "Catch replica drift before customers do",
        summary: [
          { type: "text", text: "Replica drift went undetected.", evidence: [] },
          { type: "member", memberId: "member-1" },
          {
            type: "text",
            text: " identified replica staleness as the missing signal.",
            evidence: [{ type: "evidence", id: evidenceId }],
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
                evidence: [{ type: "evidence", id: evidenceId }],
              },
            ],
          },
        ],
      } satisfies DecisionComposition;
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });
      const documentJson = JSON.stringify(document);

      expect(documentJson).toContain(
        JSON.stringify({
          type: "mention",
          attrs: {
            itemType: "person",
            id: "member-1",
            text: "Fabia",
            emoji: null,
            contextLabel: null,
          },
        }),
      );
      expect(documentJson).toContain(
        JSON.stringify({
          type: "mention",
          attrs: {
            itemType: "person",
            id: "member-2",
            text: "Bruno",
            emoji: null,
            contextLabel: null,
          },
        }),
      );
      expect(documentJson).toContain('"text":" will document the replica reset process"');
      expect(documentJson).not.toMatch(/due|deadline|2026-08-14/i);
      expect(document.content?.[1]).toMatchObject({
        type: "heading",
        attrs: { level: 2 },
      });
      expect(document.content?.[3]).toMatchObject({
        type: "details",
        attrs: { open: false },
      });
      expect(document.content?.[3]?.content?.[0]).toMatchObject({
        type: "detailsSummary",
        content: [{ type: "text", text: "Context" }],
      });
      expect(documentJson).not.toContain('"type":"bulletList"');
      expect(documentJson).not.toContain("Alternatives considered");
    }),
  );

  const namedComposition = (evidenceId: string) =>
    ({
      schemaVersion: "1",
      title: "Catch replica drift before customers do",
      summary: [
        { type: "member", memberId: "member-1" },
        {
          type: "text",
          text: " identified the missing signal.",
          evidence: [{ type: "evidence", id: evidenceId }],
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
              evidence: [{ type: "evidence", id: evidenceId }],
            },
          ],
        },
      ],
    }) satisfies DecisionComposition;

  const mentionLabels = (node: unknown): string[] => {
    if (globalThis.Array.isArray(node)) return node.flatMap(mentionLabels);
    if (typeof node !== "object" || node === null) return [];

    const candidate = node as {
      type?: unknown;
      attrs?: { itemType?: unknown; text?: unknown };
      content?: unknown;
    };
    const own =
      candidate.type === "mention" &&
      candidate.attrs?.itemType === "person" &&
      typeof candidate.attrs.text === "string"
        ? [candidate.attrs.text]
        : [];

    return [...own, ...mentionLabels(candidate.content)];
  };

  it.effect("shortens a member to their first name after the first mention", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (decoded.outcome === "insufficient") return;

      const extraction = {
        ...decoded,
        members: [
          { memberId: "member-1", displayName: "Fabia Becaus", firstName: "Fabia" },
          { memberId: "member-2", displayName: "Bruno St John", firstName: "Bruno" },
        ],
      };
      const document = yield* renderDecisionDocument({
        extraction,
        composition: namedComposition(decoded.evidence[0]?.id ?? ""),
        conversation,
      });

      expect(mentionLabels(document)).toEqual(["Fabia Becaus", "Bruno St John"]);
      expect(JSON.stringify(document)).toContain(
        '{"type":"text","text":"Fabia identified replica staleness as the missing signal.","marks":[{"type":"provenance"',
      );
    }),
  );

  it.effect("promotes grounded contributor names to a first mention", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (decoded.outcome === "insufficient") return;

      const extraction = {
        ...decoded,
        members: [
          { memberId: "member-1", displayName: "Fabia Becaus", firstName: "Fabia" },
          { memberId: "member-2", displayName: "Bruno St John", firstName: "Bruno" },
        ],
        actionItems: [],
      };
      const evidenceId = decoded.evidence[0]?.id ?? "";
      const composition = {
        schemaVersion: "1",
        title: "Catch replica drift before customers do",
        summary: [{ type: "text", text: "Replica drift gets an alert.", evidence: [] }],
        context: [
          {
            title: "Missing signal",
            content: [
              {
                type: "text",
                text: "Fabia Becaus reported the missing signal.",
                evidence: [{ type: "evidence", id: evidenceId }],
              },
              {
                type: "text",
                text: "Fabia also raised the customer-detection risk.",
                evidence: [{ type: "evidence", id: evidenceId }],
              },
              {
                type: "text",
                text: "Bruno St John summarized the result.",
                evidence: [{ type: "evidence", id: evidenceId }],
              },
            ],
          },
        ],
      } satisfies DecisionComposition;
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });
      const documentJson = JSON.stringify(document);

      expect(mentionLabels(document)).toEqual(["Fabia Becaus"]);
      expect(documentJson).toContain(
        '"text":" reported the missing signal. Fabia also raised the customer-detection risk. Bruno St John summarized the result."',
      );
    }),
  );

  it.effect("only promotes one unambiguous full member name at a sentence boundary", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (decoded.outcome === "insufficient") return;

      const [evidence] = decoded.evidence;
      if (evidence === undefined) return;

      const extraction = {
        ...decoded,
        members: [
          { memberId: "member-1", displayName: "Ann", firstName: "Ann" },
          { memberId: "member-2", displayName: "Ann Lee", firstName: "Ann" },
        ],
        evidence: [
          {
            ...evidence,
            contributors: [
              { memberId: "member-1", kind: "reported" as const },
              { memberId: "member-2", kind: "reported" as const },
            ],
          },
        ],
        actionItems: [],
      };
      const composition = {
        schemaVersion: "1",
        title: "Catch replica drift before customers do",
        summary: [{ type: "text", text: "Replica drift gets an alert.", evidence: [] }],
        context: [
          {
            title: "Missing signal",
            content: [
              {
                type: "text",
                text: "Ann Lee reported the missing signal.",
                evidence: [{ type: "evidence", id: evidence.id }],
              },
              {
                type: "text",
                text: " Ann reported a second detail.",
                evidence: [{ type: "evidence", id: evidence.id }],
              },
            ],
          },
        ],
      } satisfies DecisionComposition;
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });

      expect(mentionLabels(document)).toEqual([]);
      expect(JSON.stringify(document)).toContain(
        '"text":"Ann Lee reported the missing signal. Ann reported a second detail."',
      );
    }),
  );

  it.effect("promotes possessive full names without inserting a space before the apostrophe", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (decoded.outcome === "insufficient") return;

      const extraction = {
        ...decoded,
        members: [
          { memberId: "member-1", displayName: "Fabia Becaus", firstName: "Fabia" },
          { memberId: "member-2", displayName: "Bruno St John", firstName: "Bruno" },
        ],
        actionItems: [],
      };
      const evidenceId = decoded.evidence[0]?.id ?? "";
      const composition = {
        schemaVersion: "1",
        title: "Catch replica drift before customers do",
        summary: [{ type: "text", text: "Replica drift gets an alert.", evidence: [] }],
        context: [
          {
            title: "Missing signal",
            content: [
              {
                type: "text",
                text: "Fabia Becaus’s measurement exposed the missing signal.",
                evidence: [{ type: "evidence", id: evidenceId }],
              },
            ],
          },
        ],
      } satisfies DecisionComposition;
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });

      expect(mentionLabels(document)).toEqual(["Fabia Becaus"]);
      expect(JSON.stringify(document)).toContain(
        '"text":"’s measurement exposed the missing signal."',
      );
      expect(JSON.stringify(document)).not.toContain('"text":" ’s measurement');
    }),
  );

  it.effect("renders member connectors with stable spacing and provenance", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (decoded.outcome === "insufficient") return;

      const [evidence] = decoded.evidence;
      if (evidence === undefined) return;

      const extraction = {
        ...decoded,
        members: [
          { memberId: "member-1", displayName: "Fabia Becaus", firstName: "Fabia" },
          { memberId: "member-2", displayName: "Bruno St John", firstName: "Bruno" },
        ],
        evidence: [
          {
            ...evidence,
            contributors: [
              { memberId: "member-1", kind: "reported" as const },
              { memberId: "member-2", kind: "reported" as const },
            ],
          },
        ],
        actionItems: [],
      };
      const composition = {
        schemaVersion: "1",
        title: "Catch replica drift before customers do",
        summary: [{ type: "text", text: "Replica drift gets an alert.", evidence: [] }],
        context: [
          {
            title: "Shared concern",
            content: [
              { type: "member", memberId: "member-1" },
              { type: "text", text: " raised and ", evidence: [] },
              { type: "member", memberId: "member-2" },
              {
                type: "text",
                text: " clarified the missing signal.",
                evidence: [{ type: "evidence", id: evidence.id }],
              },
            ],
          },
          {
            title: "Missing signal",
            content: [
              { type: "member", memberId: "member-1" },
              { type: "member", memberId: "member-2" },
              {
                type: "text",
                text: " reported the missing signal.",
                evidence: [{ type: "evidence", id: evidence.id }],
              },
            ],
          },
        ],
      } satisfies DecisionComposition;
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });
      const documentJson = JSON.stringify(document);

      expect(mentionLabels(document)).toEqual(["Fabia Becaus", "Bruno St John"]);
      expect(documentJson).toContain('"type":"text","text":", "');
      expect(documentJson).toContain(
        '"type":"text","text":" raised and ","marks":[{"type":"provenance"',
      );
    }),
  );

  it.effect("leaves no adjacent text sharing one citation split into separate nodes", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (decoded.outcome === "insufficient") return;

      const extraction = {
        ...decoded,
        members: [
          { memberId: "member-1", displayName: "Fabia Becaus", firstName: "Fabia" },
          { memberId: "member-2", displayName: "Bruno St John", firstName: "Bruno" },
        ],
      };
      const document = yield* renderDecisionDocument({
        extraction,
        composition: namedComposition(decoded.evidence[0]?.id ?? ""),
        conversation,
      });

      const splitRuns: string[] = [];
      const visit = (node: JSONContent) => {
        const children = node.content ?? [];
        children.forEach((child: JSONContent, index: number) => {
          const next = children[index + 1];
          const bothText = child.type === "text" && next?.type === "text";
          const sameMarks = JSON.stringify(child.marks ?? []) === JSON.stringify(next?.marks ?? []);
          if (bothText && sameMarks) splitRuns.push(`${child.text} | ${next?.text}`);
          visit(child);
        });
      };
      visit(document as JSONContent);

      expect(splitRuns).toEqual([]);
    }),
  );

  it.effect("keeps full names when two members share a first name", () =>
    Effect.gen(function* () {
      const decoded = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (decoded.outcome === "insufficient") return;

      const extraction = {
        ...decoded,
        members: [
          { memberId: "member-1", displayName: "Fabia Becaus", firstName: "Fabia" },
          { memberId: "member-2", displayName: "Fabia St John", firstName: "Fabia" },
        ],
      };
      const document = yield* renderDecisionDocument({
        extraction,
        composition: namedComposition(decoded.evidence[0]?.id ?? ""),
        conversation,
      });

      expect(mentionLabels(document)).toEqual(["Fabia Becaus", "Fabia St John", "Fabia Becaus"]);
    }),
  );

  it.effect("marks cited context spans with their source quotes and leaves the summary clean", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const document = yield* renderDecisionDocument({
        extraction,
        composition: namedComposition(extraction.evidence[0]?.id ?? ""),
        conversation,
      });
      const summaryJson = JSON.stringify(document.content?.[0]);
      const documentJson = JSON.stringify(document);

      expect(summaryJson).not.toContain("provenance");
      expect(documentJson).toContain(
        JSON.stringify({
          type: "provenance",
          attrs: {
            sources: [
              {
                kind: "post",
                ref: "message-1",
                quote: "A customer found stale data before we did.",
              },
            ],
          },
        }),
      );
    }),
  );

  it.effect("does not resolve sources from graph nodes the document never cites", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const unusedEvidence = {
        ...extraction.evidence[0],
        id: "unused-evidence",
        sources: [{ messageId: "missing-message", quote: null }],
      };
      const document = yield* renderDecisionDocument({
        extraction: { ...extraction, evidence: [...extraction.evidence, unusedEvidence] },
        composition: {
          schemaVersion: "1",
          title: "Catch replica drift before customers do",
          summary: [
            { type: "text", text: "Sustained replica lag now triggers an alert.", evidence: [] },
          ],
          context: [],
        },
        conversation,
      });

      expect(document).toBeDefined();
    }),
  );

  it.effect("reports the cited composition path when provenance cannot resolve a message", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;

      const missingEvidence = {
        ...extraction.evidence[0],
        sources: [{ messageId: "missing-message", quote: null }],
      };
      const composition = namedComposition(missingEvidence.id);
      const error = yield* renderDecisionDocument({
        extraction: { ...extraction, evidence: [missingEvidence, ...extraction.evidence.slice(1)] },
        composition: {
          ...composition,
          summary: composition.summary.map((segment) =>
            segment.type === "text"
              ? { ...segment, evidence: [{ type: "decision", id: extraction.decision.id }] }
              : segment,
          ),
        },
        conversation,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "DecisionReferenceError",
        issue: {
          code: "unknown_reference",
          path: ["context", 0, "content", 1, "evidence", 0, "sources", 0, "messageId"],
          message: "Unknown reference",
        },
      });
    }),
  );

  it.effect("renders a cited resolution note with its dedicated provenance kind", () =>
    Effect.gen(function* () {
      const resolutionNote = {
        messageId: "decision-1",
        kind: "resolution_note" as const,
        authorMemberId: "member-1",
        parentMessageId: "message-1",
        createdAt: "2026-08-13T17:45:00.000Z",
        content: [{ type: "text" as const, text: "Wait for the status page before shipping." }],
      };
      const noteConversation = {
        ...conversation,
        resolution: { resolverMemberId: "member-1", mode: "resolve" as const },
        messages: [...conversation.messages, resolutionNote],
      };
      const noteWire = {
        ...extractionWire,
        evidence: [
          {
            ...extractionWire.evidence[0],
            statement: "Shipping must wait for the status page.",
            sources: [
              {
                messageId: "decision-1",
                quote: "Wait for the status page before shipping.",
              },
            ],
          },
          ...extractionWire.evidence.slice(1),
        ],
      } satisfies DecisionExtractionWire;
      const extraction = yield* decodeDecisionExtraction(noteConversation, noteWire);
      if (extraction.outcome === "insufficient") return;

      const document = yield* renderDecisionDocument({
        extraction,
        composition: namedComposition(extraction.evidence[0]?.id ?? ""),
        conversation: noteConversation,
      });

      expect(JSON.stringify(document)).toContain(
        JSON.stringify({
          type: "provenance",
          attrs: {
            sources: [
              {
                kind: "resolution_note",
                ref: "decision-1",
                quote: "Wait for the status page before shipping.",
              },
            ],
          },
        }),
      );
    }),
  );

  it.effect("normalizes semicolon titles to headline commas at wire decode", () =>
    Effect.gen(function* () {
      const composition = yield* Schema.decodeUnknown(DecisionCompositionWireSchema)({
        title: "Alert on replica lag; page the on-call",
        summary: [{ type: "text", text: "The team will alert on replica lag.", evidence: [] }],
        context: [],
      });

      expect(composition.title).toBe("Alert on replica lag, page the on-call");
    }),
  );

  it.effect("renders non-chosen alternatives in extraction order", () =>
    Effect.gen(function* () {
      const expanded = {
        ...extractionWire,
        options: [
          ...extractionWire.options,
          {
            id: "option-2",
            disposition: "rejected",
            statement: "Rely on customer reports for stale replicas.",
            contributors: [{ memberId: "m1", kind: "proposed" }],
            dispositionReason: "Customers found the outage before the team did.",
            dispositionSources: [{ messageId: "message-1", quote: null }],
            sources: [{ messageId: "message-1", quote: null }],
            reasonEvidenceIds: ["evidence-1"],
          },
          {
            id: "option-3",
            disposition: "superseded",
            statement: "Alert on every brief replica lag spike.",
            contributors: [{ memberId: "m1", kind: "proposed" }],
            dispositionReason: null,
            dispositionSources: [],
            sources: [{ messageId: "message-1", quote: null }],
            reasonEvidenceIds: ["evidence-2"],
          },
          {
            id: "option-4",
            disposition: "deferred",
            statement: "Replace the replica reset automation.",
            contributors: [{ memberId: "m1", kind: "proposed" }],
            dispositionReason: null,
            dispositionSources: [],
            sources: [{ messageId: "message-1", quote: null }],
            reasonEvidenceIds: [],
          },
        ],
      } satisfies DecisionExtractionWire;
      const extraction = yield* decodeDecisionExtraction(conversation, expanded);
      if (extraction.outcome === "insufficient") return;

      const composition = {
        schemaVersion: "1",
        title: "Catch replica drift before customers do",
        summary: [
          { type: "text", text: "Sustained replica lag now triggers an alert.", evidence: [] },
        ],
        context: [],
      } satisfies DecisionComposition;
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });
      const documentJson = JSON.stringify(document);
      const rejectedIndex = documentJson.indexOf("Rely on customer reports for stale replicas.");
      const supersededIndex = documentJson.indexOf("Alert on every brief replica lag spike.");
      const deferredIndex = documentJson.indexOf("Replace the replica reset automation.");

      expect(documentJson).toContain("Alternatives considered");
      expect(documentJson).toContain('"text":"Rejected"');
      expect(documentJson).toContain('"text":"Superseded"');
      expect(documentJson).toContain('"text":"Deferred"');
      expect(rejectedIndex).toBeGreaterThan(-1);
      expect(rejectedIndex).toBeLessThan(supersededIndex);
      expect(supersededIndex).toBeLessThan(deferredIndex);
      expect(documentJson).toContain('{"type":"italic"},{"type":"provenance"');
      expect(documentJson).toContain('"text":" Customers found the outage before the team did."');
      expect(documentJson).toContain('"ref":"message-1"');
    }),
  );

  it.effect("normalizes sentence and mention punctuation spacing", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(conversation, extractionWire);
      if (extraction.outcome === "insufficient") return;
      const evidenceId = extraction.evidence[0]?.id ?? "";

      const composition = {
        schemaVersion: "1",
        title: "Catch replica drift before customers do",
        summary: [
          { type: "text", text: "Deploy ordering is brittle.", evidence: [] },
          { type: "text", text: "The manual recovery path remains necessary.", evidence: [] },
          { type: "member", memberId: "member-1" },
          {
            type: "text",
            text: " , who clarified the missing signal. The reset lived in ",
            evidence: [{ type: "evidence", id: evidenceId }],
          },
          { type: "member", memberId: "member-1" },
          {
            type: "text",
            text: " 's shell history.",
            evidence: [{ type: "evidence", id: evidenceId }],
          },
        ],
        context: [],
      } satisfies DecisionComposition;
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });
      const documentJson = JSON.stringify(document);

      expect(documentJson).toContain(
        '"text":"Deploy ordering is brittle. The manual recovery path remains necessary. "',
      );
      expect(documentJson).toContain(
        '"text":", who clarified the missing signal. The reset lived in Fabia\'s shell history."',
      );
    }),
  );
});
