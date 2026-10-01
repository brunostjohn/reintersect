import type {
  DecidedDecisionExtraction,
  DecisionConversation,
  DecisionExtractionWire,
} from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareDecisionComposition } from "#composition/context";
import { prepareDecisionConversation } from "#conversation/index";
import { DecisionExtractionContext, prepareDecisionExtraction } from "#extraction/context";
import { decodePreparedDecisionExtraction } from "#extraction/decode";
import {
  createCompositionPrompt,
  createCompositionRepairPrompt,
  createExtractionPrompt,
  createExtractionRepairPrompt,
} from "#prompts";

const memberId = "member-record-a";
const foreignMemberId = "member-record-outside-directory";
const messageId = "post-release-plan";
const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-repair-prompt",
  referenceTime: "2026-08-26T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Repair prompt" }],
  members: [{ memberId, displayName: "Mara" }],
  messages: [
    {
      messageId,
      kind: "post",
      authorMemberId: memberId,
      parentMessageId: null,
      createdAt: "2026-08-26T17:00:00.000Z",
      content: [{ type: "text", text: "Ship the repair prompt." }],
    },
  ],
} satisfies DecisionConversation;
const invalidExtraction = {
  outcome: "decided",
  decision: {
    statement: "Ship the repair prompt.",
    contributors: [{ memberId: "m1", kind: "proposed" }],
    sources: [{ messageId, quote: null }],
    category: "process",
    impactDomains: ["operations"],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [
    {
      statement: "ship the repair prompt",
      ownerMemberId: foreignMemberId,
      ownershipKind: "self_committed",
      assignedByMemberId: null,
      dueText: null,
      ownershipSources: [{ messageId, quote: null, role: "commitment" }],
    },
  ],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies DecisionExtractionWire;

const collidingConversation = {
  ...conversation,
  members: [
    { memberId: memberId, displayName: "Mara" },
    { memberId: "m1", displayName: "Devin" },
  ],
  messages: [
    conversation.messages[0],
    {
      messageId: "reply-collision",
      kind: "reply",
      authorMemberId: "m1",
      parentMessageId: messageId,
      createdAt: "2026-08-26T17:15:00.000Z",
      content: [{ type: "text", text: "I will ship it." }],
    },
  ],
} satisfies DecisionConversation;

const compositionExtraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId, displayName: "Mara" }],
  decision: {
    id: "decision-1",
    statement: "Route morning deliveries through the west bay",
    contributors: [{ memberId, kind: "proposed" }],
    sources: [{ messageId, quote: null }],
    category: "process",
    impactDomains: ["operations"],
    evidenceIds: ["evidence-1"],
    goalIds: ["goal-1"],
  },
  goals: [
    {
      id: "goal-1",
      statement: "Keep morning deliveries within demonstrated capacity",
      contributors: [],
      sources: [{ messageId, quote: null }],
      successCriteria: null,
      successCriteriaSources: null,
    },
  ],
  entities: [],
  evidence: [
    {
      id: "evidence-1",
      kind: "metric",
      statement: "The west bay handled 18 pallets per hour",
      contributors: [{ memberId, kind: "reported" }],
      sources: [{ messageId, quote: null }],
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const prepareExtraction = Effect.fn("test.preparePromptExtraction")(function* (
  inputConversation: DecisionConversation,
) {
  const prepared = yield* prepareDecisionConversation(inputConversation);

  return prepareDecisionExtraction(prepared);
});

describe("extraction prompts", () => {
  it.effect(
    "projects resolved names to the same member handles in initial and repair prompts",
    () =>
      Effect.gen(function* () {
        const prepared = yield* prepareExtraction({
          ...conversation,
          memberNameMatches: [{ name: "Mara", memberId }],
        });

        expect(prepared.modelInput.memberNameMatches).toEqual([{ name: "Mara", memberId: "m1" }]);
        expect(createExtractionPrompt(prepared)).toContain("use its mapped memberId");
        expect(
          createExtractionRepairPrompt({ prepared, invalidExtraction, validationIssues: [] }),
        ).toContain("use its mapped memberId");
      }),
  );

  it.effect("carries member ambiguity into extraction and repair only when supplied", () =>
    Effect.gen(function* () {
      const withoutAmbiguity = yield* prepareExtraction(conversation);
      const withAmbiguity = yield* prepareExtraction({
        ...conversation,
        ambiguousMemberNames: ["Fabia"],
      });

      expect(withAmbiguity.modelInput.ambiguousMemberNames).toEqual(["Fabia"]);
      expect(createExtractionPrompt(withoutAmbiguity)).not.toContain("ambiguousMemberNames lists");
      expect(createExtractionPrompt(withAmbiguity)).toContain("ambiguousMemberNames lists");
      expect(
        createExtractionRepairPrompt({
          prepared: withAmbiguity,
          invalidExtraction,
          validationIssues: [],
        }),
      ).toContain("ambiguousMemberNames lists");
    }),
  );

  it.effect("adds memory guidance only when remembered context is supplied", () =>
    Effect.gen(function* () {
      const withoutMemory = yield* prepareExtraction(conversation);
      const withMemory = yield* prepareExtraction({
        ...conversation,
        memoryContext: "Harbor is the sealed blue-bin setup.",
      });
      const repairOptions = { invalidExtraction, validationIssues: [] };

      expect(createExtractionPrompt(withoutMemory)).not.toContain("memoryContext is historical");
      expect(createExtractionPrompt(withMemory)).toContain("memoryContext is historical");
      expect(
        createExtractionRepairPrompt({ ...repairOptions, prepared: withoutMemory }),
      ).not.toContain("memoryContext is historical");
      expect(createExtractionRepairPrompt({ ...repairOptions, prepared: withMemory })).toContain(
        "memoryContext is historical",
      );
    }),
  );

  it.effect("keeps the member-handle instruction limited to the transport substitution", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareExtraction(conversation);
      const prompt = createExtractionPrompt(prepared);
      const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1));

      expect(prompt).toContain(
        "Member fields copy the exact memberId value from the member directory.",
      );
      expect(prompt).not.toContain("message author fields and mentions use the same handles");
      expect(payload).toEqual({ conversation: prepared.modelInput });
    }),
  );

  it.effect("explains custom emoji and reactions and carries both in the payload", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareExtraction({
        ...conversation,
        messages: [
          {
            ...conversation.messages[0],
            reactions: [{ emoji: ":ship_it:", count: 2, memberIds: [memberId] }],
          },
        ],
        customEmoji: [{ name: ":ship_it:", meaning: "approved, ready to ship", removed: false }],
      });
      const prompt = createExtractionPrompt(prepared);
      const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1));

      expect(prompt).toContain(":name: tokens listed under customEmoji are workspace custom emoji");
      expect(prompt).toContain("a shortcode never appears in a statement");
      expect(prompt).toContain("A message may list reactions");
      expect(prompt).toContain(
        "reactions alone never turn a discussion without a proposal into a decision",
      );
      expect(prompt).toContain('counts like a written "agreed"');
      expect(payload.conversation.post.reactions).toEqual([
        { emoji: ":ship_it:", count: 2, by: ["m1"] },
      ]);
      expect(payload.conversation.customEmoji).toEqual([
        { name: ":ship_it:", meaning: "approved, ready to ship" },
      ]);
    }),
  );

  it.effect("preserves model handles and unknown references in repair prompts", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareExtraction(conversation);
      const error = yield* decodePreparedDecisionExtraction(invalidExtraction).pipe(
        Effect.provideService(DecisionExtractionContext, prepared),
        Effect.flip,
      );
      const prompt = createExtractionRepairPrompt({
        prepared,
        invalidExtraction,
        validationIssues: error.issues,
      });
      const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1));

      expect(payload.conversation).toEqual(prepared.modelInput);
      expect(payload).not.toHaveProperty("quoteRepairs");
      expect(prompt).not.toContain(memberId);
      expect(prompt).toContain(foreignMemberId);
      expect(prompt).toContain(messageId);
      expect(prompt).toContain('"contributors":[{"memberId":"m1"');
      expect(prompt).toContain(`"ownerMemberId":"${foreignMemberId}"`);
      expect(prompt).toContain("Unknown member reference outside the member handle namespace.");
    }),
  );

  it.effect("preserves request-local handles when an opaque member id collides with one", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareExtraction(collidingConversation);
      const prompt = createExtractionRepairPrompt({
        prepared,
        invalidExtraction: {
          ...invalidExtraction,
          actionItems: [
            {
              ...invalidExtraction.actionItems[0],
              ownerMemberId: "m1",
            },
          ],
        },
        validationIssues: [{ code: "ownership_mismatch", path: [], message: "Invalid owner." }],
      });
      const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1)) as {
        readonly conversation: {
          readonly members: readonly { readonly memberId: string }[];
          readonly post: { readonly authorMemberId: string };
          readonly replies: readonly { readonly authorMemberId: string }[];
        };
        readonly previousAttempt: DecisionExtractionWire;
      };

      expect(payload.conversation).toEqual(prepared.modelInput);
      expect(payload.conversation.members).toEqual([
        { memberId: "m1", displayName: "Mara" },
        { memberId: "m2", displayName: "Devin" },
      ]);
      expect(payload.conversation.post.authorMemberId).toBe("m1");
      expect(payload.conversation.replies[0]?.authorMemberId).toBe("m2");
      expect(payload.previousAttempt.outcome).toBe("decided");
      if (payload.previousAttempt.outcome !== "decided")
        throw new Error("Expected a decided attempt");

      expect(payload.previousAttempt.decision.contributors).toEqual([
        { memberId: "m1", kind: "proposed" },
      ]);
      expect(payload.previousAttempt.actionItems[0]?.ownerMemberId).toBe("m1");
      expect(prompt).not.toContain(memberId);
    }),
  );
});

describe("composition prompts", () => {
  it("injects only the prepared composition projection", () => {
    const prepared = prepareDecisionComposition(compositionExtraction);
    const prompt = createCompositionPrompt(prepared);
    const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1));

    expect(payload).toEqual(prepared.projection);
    expect(prompt).not.toContain(memberId);
    expect(prompt).not.toContain(messageId);
    expect(payload.requiredNodes).toEqual(["d", "g1", "e1"]);
  });

  it("reuses the prepared projection and request-local handles during repair", () => {
    const prepared = prepareDecisionComposition(compositionExtraction);
    const invalidComposition = {
      title: "Route morning deliveries through the west bay",
      summary: [
        {
          type: "text" as const,
          text: "The route has supporting evidence.",
          refs: ["e404"],
        },
      ],
      context: [],
    };
    const prompt = createCompositionRepairPrompt({
      prepared,
      invalidComposition,
      validationError: "summary[0].refs[0]: Unknown reference",
    });
    const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1));

    expect(payload).toEqual({
      projection: prepared.projection,
      previousAttempt: invalidComposition,
    });
    expect(prompt).not.toContain(memberId);
    expect(prompt).not.toContain(messageId);
  });
});
