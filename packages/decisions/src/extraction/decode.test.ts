import type { DecisionConversation, DecisionExtractionWire } from "#schemas";
import type { DecisionValidationIssue } from "#shared/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Either, Schema } from "effect";
import { prepareDecisionConversation } from "#conversation/index";
import { DecisionExtractionWireSchema } from "#extraction/schemas";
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

const appConversation = {
  ...conversation,
  members: [...conversation.members, { memberId: "app-1", displayName: "GitHub", kind: "app" }],
  messages: [
    ...conversation.messages,
    {
      messageId: "message-2",
      kind: "reply",
      authorMemberId: "app-1",
      parentMessageId: "message-1",
      createdAt: "2026-08-13T17:05:00.000Z",
      content: [{ type: "text", text: "I will page the on-call engineer." }],
    },
  ],
} satisfies DecisionConversation;

const appEvidenceWire = {
  ...wire,
  evidence: [
    ...wire.evidence,
    {
      id: "evidence-2",
      kind: "incident",
      statement: "The on-call engineer was paged.",
      contributors: [{ memberId: "m3", kind: "reported" }],
      sources: [{ messageId: "message-2", quote: null }],
    },
  ],
} satisfies DecisionExtractionWire;

describe("decision extraction decode", () => {
  it.effect("rejects a memory-only quotation while retaining authored message grounding", () =>
    Effect.gen(function* () {
      const memoryContext = "The team previously chose a daily restart.";
      const input = { ...conversation, memoryContext };
      const extraction = yield* decodeDecisionExtraction(input, wire);
      const error = yield* decodeDecisionExtraction(input, {
        ...wire,
        evidence: [
          {
            ...wire.evidence[0],
            statement: memoryContext,
            sources: [{ messageId: "message-1", quote: memoryContext }],
          },
        ],
      }).pipe(Effect.flip);

      expect(extraction.outcome).toBe("decided");
      expectIssue(error.issues, {
        code: "quote_mismatch",
        path: ["evidence", 0, "sources", 0, "quote"],
        message: "Quote does not appear verbatim in its cited message",
      });
    }),
  );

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

  it.effect("keeps app members out of the related members that become participants", () =>
    Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(appConversation, appEvidenceWire);

      expect(extraction.outcome).toBe("decided");
      if (extraction.outcome !== "decided") throw new Error("Expected a decided extraction");

      expect(extraction.evidence[1]?.contributors).toEqual([
        { memberId: "app-1", kind: "reported" },
      ]);
      expect(Array.map(extraction.relatedMembers, (member) => member.memberId)).toEqual([
        "member-1",
      ]);
    }),
  );

  it.effect("rejects an action item owned by an app member", () => {
    const invalid = {
      ...wire,
      actionItems: [
        {
          statement: "Page the on-call engineer.",
          ownerMemberId: "m3",
          ownershipKind: "self_committed",
          assignedByMemberId: null,
          dueText: null,
          ownershipSources: [
            {
              messageId: "message-2",
              quote: "I will page the on-call engineer.",
              role: "commitment",
            },
          ],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(appConversation, invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues).toEqual([
        expect.objectContaining({
          code: "ownership_mismatch",
          path: ["actionItems", 0, "ownerMemberId"],
          message: "Apps cannot own action items",
        }),
      ]);
    });
  });

  it.effect("decodes an extraction whose app member name is at the length limit", () =>
    Effect.gen(function* () {
      const displayName = "G".repeat(200);
      const extraction = yield* decodeDecisionExtraction(
        {
          ...appConversation,
          members: [...conversation.members, { memberId: "app-1", displayName, kind: "app" }],
        },
        appEvidenceWire,
      );

      expect(extraction.outcome).toBe("decided");
      if (extraction.outcome !== "decided") throw new Error("Expected a decided extraction");

      expect(extraction.members[2]).toEqual({ memberId: "app-1", displayName, kind: "app" });
    }),
  );

  it.effect("accepts an app member as the assigner of a person's action item", () => {
    const assignedByApp = {
      ...appEvidenceWire,
      actionItems: [
        {
          statement: "Page the on-call engineer.",
          ownerMemberId: "m1",
          ownershipKind: "directly_assigned",
          assignedByMemberId: "m3",
          dueText: null,
          ownershipSources: [
            {
              messageId: "message-2",
              quote: "I will page the on-call engineer.",
              role: "assignment",
            },
          ],
        },
      ],
    } satisfies DecisionExtractionWire;

    return Effect.gen(function* () {
      const extraction = yield* decodeDecisionExtraction(appConversation, assignedByApp);

      expect(extraction.outcome).toBe("decided");
      if (extraction.outcome !== "decided") throw new Error("Expected a decided extraction");

      expect(extraction.actionItems[0]).toEqual(
        expect.objectContaining({ ownerMemberId: "member-1", assignedByMemberId: "app-1" }),
      );
      expect(Array.map(extraction.relatedMembers, (member) => member.memberId)).toEqual([
        "member-1",
      ]);
    });
  });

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

describe("resource sources", () => {
  const issueRef = "linear:issue:REI-482";
  const resourceConversation = {
    ...conversation,
    references: [
      {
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
        linkedToPost: false,
        parts: [
          {
            partId: "comment:c1",
            kind: "comment",
            author: "Dana",
            bot: false,
            url: "https://linear.app/acme/issue/REI-482#c1",
            text: "The cursor expires after ninety seconds, so page two always fails.",
            truncated: false,
            createdAt: "2026-08-13T16:00:00.000Z",
          },
        ],
        coverage: "complete",
        omittedKinds: [],
        capturedAt: "2026-08-13T18:00:00.000Z",
        unavailableReason: null,
      },
    ],
    messages: [
      {
        ...conversation.messages[0],
        content: [
          { type: "text", text: "Replica lag stayed high for two minutes. See " },
          { type: "reference", kind: "resource", referenceId: issueRef },
        ],
      },
    ],
  } satisfies DecisionConversation;
  const resourceSource = {
    referenceId: "r1",
    partId: "comment:c1",
    quote: "page two always fails",
  };
  const resourceWire = {
    ...wire,
    evidence: [
      {
        id: "evidence-1",
        kind: "incident",
        statement: "The sync cursor expires after ninety seconds.",
        contributors: [{ memberId: "m1", kind: "reported" }],
        sources: [resourceSource],
      },
    ],
  } satisfies DecisionExtractionWire;

  it.effect(
    "stores the persistent resource identity and drops contributors without a message source",
    () =>
      Effect.gen(function* () {
        const extraction = yield* decodeDecisionExtraction(resourceConversation, resourceWire);

        if (extraction.outcome !== "decided") throw new Error("Expected a decided extraction");

        expect(extraction.evidence[0]?.sources).toEqual([
          { referenceId: issueRef, partId: "comment:c1", quote: "page two always fails" },
        ]);
        expect(extraction.evidence[0]?.contributors).toEqual([]);
        expect(extraction.relatedMembers).toEqual([
          { memberId: "member-1", role: "contributor", sourceMessageIds: ["message-1"] },
        ]);
      }),
  );

  it.effect("resolves disposition resource sources even when their reason needs repair", () =>
    Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(resourceConversation, {
        ...resourceWire,
        options: [
          {
            ...wire.options[0],
            disposition: "deferred",
            reasonEvidenceIds: [],
            dispositionReason: null,
            dispositionSources: [resourceSource],
          },
        ],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "extraction_invariant",
          path: ["options", 0, "dispositionReason"],
          message: "Disposition sources require the reason they support",
        },
      ]);
    }),
  );

  it.effect("grounds resource quotes against the cited part only", () =>
    Effect.gen(function* () {
      const error = yield* decodeDecisionExtraction(resourceConversation, {
        ...resourceWire,
        evidence: [
          {
            ...resourceWire.evidence[0],
            sources: [
              { ...resourceSource, quote: "Replica lag stayed high" },
              { ...resourceSource, partId: "body" },
              { referenceId: "r9", partId: "comment:c1", quote: "page two" },
            ],
          },
        ],
      }).pipe(Effect.flip);

      expectIssue(error.issues, {
        code: "quote_mismatch",
        path: ["evidence", 0, "sources", 0, "quote"],
        message: "Quote does not appear verbatim in its cited resource part",
      });
      expectIssue(error.issues, {
        code: "unknown_reference",
        path: ["evidence", 0, "sources", 1, "partId"],
        message: "Unknown resource part",
      });
      expectIssue(error.issues, {
        code: "unknown_reference",
        path: ["evidence", 0, "sources", 2, "referenceId"],
        message:
          'Unknown resource handle "r9"; a resource source must name a resource entry from the references directory.',
      });
      expect(error.issues).toHaveLength(3);
    }),
  );

  it("rejects a resource source without a quote and a resource ownership source", () => {
    {
      const decoded = Schema.decodeUnknownEither(DecisionExtractionWireSchema)({
        ...resourceWire,
        evidence: [{ ...resourceWire.evidence[0], sources: [{ ...resourceSource, quote: null }] }],
      });
      const ownership = Schema.decodeUnknownEither(DecisionExtractionWireSchema)({
        ...resourceWire,
        actionItems: [
          {
            statement: "retry the sync",
            ownerMemberId: "m1",
            ownershipKind: "self_committed",
            assignedByMemberId: null,
            dueText: null,
            ownershipSources: [{ ...resourceSource, role: "commitment" }],
          },
        ],
      });

      expect(Either.isLeft(decoded)).toBe(true);
      expect(Either.isLeft(ownership)).toBe(true);
    }
  });
});
