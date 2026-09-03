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
  createExtractionPrompt,
  createExtractionRepairPrompt,
} from "#prompts";
import { describeDecisionValidationIssues } from "#shared/validation";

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
        validationError: describeDecisionValidationIssues(error.issues),
      });
      const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n") + 1));

      expect(payload.conversation).toEqual(prepared.modelInput);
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
        validationError: "Invalid owner.",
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
  it("uses the Wave 1 record hierarchy without contradictory legacy guidance", () => {
    const prepared = prepareDecisionComposition(compositionExtraction);
    const prompt = createCompositionPrompt(prepared);

    expect(prompt).toContain("Priority order:");
    expect(prompt).toContain(
      "The governing decision, supplied goals, and core evidence are materially expressed.",
    );
    expect(prompt).toContain(
      "The first sentence states the resolved operating state as plain fact",
    );
    expect(prompt).toContain("a natural subject and verb");
    expect(prompt).toContain("Write title and summary for a reader months later");
    expect(prompt).toContain("omit relative calendar language such as this sprint");
    expect(prompt).toContain("Each context section contains one to five grounded sentences");
    expect(prompt).toContain("That generated section is the sole catalog of non-chosen options");
    expect(prompt).toContain(
      "Context instead uses reason evidence to explain a constraint or distinction",
    );
    expect(prompt).toContain("Write from inside the organization in declarative present tense");
    expect(prompt).toContain(
      "When closure came from agreement alone, carry the substance that was agreed to.",
    );
    expect(prompt).toContain("Example output:");
    expect(prompt).toContain('"governingDecision"');
    expect(prompt).not.toContain("State what happened");
    expect(prompt).not.toContain("important evidence, alternatives");
    expect(prompt).not.toContain("Each context section is two to five full sentences");
    expect(prompt).not.toContain("Rejected, superseded, and deferred options are rendered");
    expect(prompt).not.toContain("When a member follows text");
    expect(prompt).toContain('"text":" and ","evidence":[]');
    expect(prompt).toContain("then proposed routing morning deliveries");
    expect(prompt).toContain(
      '"evidence":[{"type":"decision","id":"decision-1"},{"type":"evidence","id":"evidence-1"}]',
    );
  });
});
