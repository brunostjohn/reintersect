import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import { describe, expect, it } from "vitest";
import { mapCompositionFixtureIdentifiers } from "#evals/decisions/composition/identifierMapping";
import { deterministicDecisionEvalId } from "#evals/decisions/extraction/identifierMapping";

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [
    { memberId: "member-one", displayName: "One" },
    { memberId: "member-two", displayName: "Two" },
  ],
  decision: {
    id: "wupub25uq0fd7kk670sm6fjm",
    statement: "Proceed.",
    sources: [{ messageId: "message-post", quote: "We will proceed." }],
    contributors: [{ memberId: "member-one", kind: "proposed" }],
    category: "process",
    impactDomains: ["operations"],
    evidenceIds: ["s20kbjd6ppk6yqkfvyftjq7u"],
    goalIds: [],
  },
  goals: [
    {
      id: "g20kbjd6ppk6yqkfvyftjq7u",
      statement: "Ship it",
      sources: [{ messageId: "message-post", quote: null }],
      contributors: [],
      successCriteria: "Done by Friday",
      successCriteriaSources: [{ messageId: "message-reply", quote: null }],
    },
  ],
  entities: [
    {
      id: "e20kbjd6ppk6yqkfvyftjq7u",
      name: "The system",
      kind: "system",
      sources: [{ messageId: "message-post", quote: null }],
    },
  ],
  evidence: [
    {
      id: "s20kbjd6ppk6yqkfvyftjq7u",
      statement: "It broke",
      kind: "incident",
      sources: [{ messageId: "message-reply", quote: null }],
      contributors: [{ memberId: "member-two", kind: "reported" }],
    },
  ],
  options: [
    {
      id: "o10kbjd6ppk6yqkfvyftjq7u",
      statement: "Do it now",
      disposition: "chosen",
      sources: [{ messageId: "message-post", quote: null }],
      contributors: [],
    },
    {
      id: "o20kbjd6ppk6yqkfvyftjq7u",
      statement: "Wait a week",
      disposition: "rejected",
      reasonEvidenceIds: [],
      dispositionReason: "Too slow",
      dispositionSources: [{ messageId: "message-reply", quote: null }],
      sources: [{ messageId: "message-post", quote: null }],
      contributors: [],
    },
  ],
  actionItems: [
    {
      id: "a20kbjd6ppk6yqkfvyftjq7u",
      statement: "Do the work",
      ownerMemberId: "member-two",
      ownershipKind: "directly_assigned",
      assignedByMemberId: "member-one",
      dueText: null,
      ownershipSources: [
        { messageId: "message-post", quote: "Two, take this", role: "assignment" },
      ],
    },
  ],
  reviewTriggers: [
    {
      id: "r20kbjd6ppk6yqkfvyftjq7u",
      statement: "Revisit in March",
      kind: "date",
      sources: [{ messageId: "message-reply", quote: null }],
    },
  ],
  unresolvedQuestions: [],
  relatedMembers: [
    {
      memberId: "member-two",
      role: "action_owner",
      sourceMessageIds: ["message-post", "message-reply"],
    },
  ],
} satisfies DecidedDecisionExtraction;

describe("mapCompositionFixtureIdentifiers", () => {
  const name = "01-fixture.json";
  const mapped = mapCompositionFixtureIdentifiers({ name, extraction });
  const memberTwo = deterministicDecisionEvalId(name, "member-two");
  const messagePost = deterministicDecisionEvalId(name, "message-post");
  const messageReply = deterministicDecisionEvalId(name, "message-reply");

  it("rewrites member and message identifiers while preserving node ids and text", () => {
    expect(mapped.members[1]?.memberId).toBe(memberTwo);
    expect(mapped.decision.id).toBe("wupub25uq0fd7kk670sm6fjm");
    expect(mapped.decision.sources[0]).toEqual({
      messageId: messagePost,
      quote: "We will proceed.",
    });
    expect(mapped.decision.contributors[0]?.memberId).toBe(
      deterministicDecisionEvalId(name, "member-one"),
    );
    expect(mapped.decision.evidenceIds).toEqual(["s20kbjd6ppk6yqkfvyftjq7u"]);
    expect(mapped.goals[0]?.successCriteriaSources?.[0]).toMatchObject({ messageId: messageReply });
    expect(mapped.entities[0]?.sources[0]).toMatchObject({ messageId: messagePost });
    expect(mapped.evidence[0]?.contributors[0]?.memberId).toBe(memberTwo);
    expect(mapped.reviewTriggers[0]?.sources[0]).toMatchObject({ messageId: messageReply });
  });

  it("maps ownership, disposition, and related-member references per option arm", () => {
    const [chosen, rejected] = mapped.options;

    expect(
      rejected !== undefined &&
        rejected.disposition !== "chosen" &&
        rejected.dispositionReason !== null &&
        rejected.dispositionSources[0],
    ).toMatchObject({ messageId: messageReply });
    expect(chosen?.sources[0]).toMatchObject({ messageId: messagePost });
    expect(mapped.actionItems[0]?.ownerMemberId).toBe(memberTwo);
    expect(mapped.actionItems[0]?.assignedByMemberId).toBe(
      deterministicDecisionEvalId(name, "member-one"),
    );
    expect(mapped.actionItems[0]?.ownershipSources[0]).toEqual({
      messageId: messagePost,
      quote: "Two, take this",
      role: "assignment",
    });
    expect(mapped.relatedMembers[0]?.memberId).toBe(memberTwo);
    expect(mapped.relatedMembers[0]?.sourceMessageIds).toEqual([messagePost, messageReply]);
  });
});
