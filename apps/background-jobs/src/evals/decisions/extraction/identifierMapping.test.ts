import type { DecisionCallReference, DecisionConversation } from "@reintersect/decisions";
import type { DecisionEvalExpectation } from "#evals/decisions/extraction/assertions";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";
import { describe, expect, it } from "vitest";
import {
  deterministicDecisionEvalId,
  mapDecisionFixtureIdentifiers,
} from "#evals/decisions/extraction/identifierMapping";

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-mapping",
  referenceTime: "2026-08-18T20:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: "reply-one",
  resolution: { resolverMemberId: "member-one", mode: "reply_and_resolve" },
  title: [{ type: "text", text: "Mapping" }],
  members: [
    { memberId: "member-one", displayName: "One" },
    { memberId: "member-two", displayName: "Two" },
  ],
  memberNameMatches: [{ name: "Two", memberId: "member-two" }],
  messages: [
    {
      messageId: "post-one",
      kind: "post",
      authorMemberId: "member-one",
      parentMessageId: null,
      createdAt: "2026-08-18T19:00:00.000Z",
      content: [
        { type: "text", text: "We will proceed, " },
        { type: "personMention", memberId: "member-two" },
      ],
    },
    {
      messageId: "reply-one",
      kind: "reply",
      authorMemberId: "member-two",
      parentMessageId: "post-one",
      createdAt: "2026-08-18T19:10:00.000Z",
      content: [{ type: "text", text: "Agreed." }],
      reactions: [{ emoji: "👍", count: 2, memberIds: ["member-one", "member-two"] }],
    },
  ],
} satisfies DecisionConversation;

const expectation = {
  expectedOutcome: "decided",
  decisionIncludes: [],
  requiredEvidenceIncludes: [],
  requiredActionItems: [{ ownerMemberId: "member-two", statementIncludes: "proceed" }],
  forbiddenActionIncludes: [],
  forbiddenOptionIncludes: [],
  expectedActionCount: 1,
  requiredReviewTriggerIncludes: [],
  expectedReviewTriggerCount: 0,
  requiredOptions: [],
} satisfies DecisionEvalExpectation;

const goldGraph = {
  decision: {
    statement: "Proceed.",
    sourceMessageIds: ["reply-one"],
    contributorMemberIds: ["member-two"],
    evidenceKeys: [],
    goalKeys: [],
  },
  goals: [],
  entities: [{ key: "system", name: "The system", kind: null, sourceMessageIds: ["post-one"] }],
  evidence: [],
  options: [],
  actionItems: [
    {
      key: "task",
      statement: "Do the work",
      ownerMemberId: "member-two",
      ownershipKind: "self_committed",
      dueText: null,
      ownershipSourceMessageIds: ["reply-one"],
    },
  ],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies GoldDecisionGraph;

describe("deterministicDecisionEvalId", () => {
  it("produces stable production-shaped ids scoped by fixture", () => {
    const id = deterministicDecisionEvalId("01-fixture", "post-one");

    expect(id).toMatch(/^[a-z][a-z0-9]{23}$/);
    expect(deterministicDecisionEvalId("01-fixture", "post-one")).toBe(id);
    expect(deterministicDecisionEvalId("01-fixture", "reply-one")).not.toBe(id);
    expect(deterministicDecisionEvalId("02-fixture", "post-one")).not.toBe(id);
  });
});

describe("mapDecisionFixtureIdentifiers", () => {
  it("maps native call identities, links, and evidence without turning participants into members", () => {
    const name = "75-native-call.json";
    const mapId = (id: string) => deterministicDecisionEvalId(name, id);
    const referenceId = "reintersect:call:call-one";
    const url =
      "https://app.reintersect.com/circles/test/conversation/post-one/call/call-one/summary";
    const call = {
      callId: "call-one",
      transcriptVersion: 2,
      segmentId: "segment-one",
      seq: 9,
      participantId: "participant-guest",
      speakerKind: "guest",
      startMs: 100,
      endMs: 200,
    } as const;
    const resource = {
      referenceId,
      kind: "resource",
      provider: "reintersect",
      objectKind: "call",
      identifier: "call:call-one",
      url,
      label: "Planning call",
      emoji: null,
      contextLabel: null,
      state: null,
      linkedToPost: true,
      callId: call.callId,
      transcriptVersion: call.transcriptVersion,
      startedAt: null,
      endedAt: conversation.referenceTime,
      summaryContext: "A generated synopsis.",
      parts: [
        {
          partId: call.segmentId,
          kind: "transcript",
          author: "Guest One",
          bot: false,
          url: `${url}?pane=transcript&segment=9&transcriptVersion=2`,
          text: "The trial had seven spills.",
          truncated: false,
          createdAt: conversation.referenceTime,
          call,
        },
        {
          partId: "segment-two",
          kind: "transcript",
          author: null,
          bot: false,
          url: null,
          text: "Use closed crates.",
          truncated: false,
          createdAt: conversation.referenceTime,
          call: { ...call, segmentId: "segment-two", seq: 10 },
        },
      ],
      coverage: "complete",
      omittedKinds: [],
      capturedAt: conversation.referenceTime,
      unavailableReason: null,
    } satisfies DecisionCallReference;
    const source = { referenceId, partId: call.segmentId };
    const mapped = mapDecisionFixtureIdentifiers({
      name,
      conversation: {
        ...conversation,
        references: [resource],
        title: [{ type: "reference", kind: "resource", referenceId }],
        messages: [
          {
            ...conversation.messages[0],
            content: [{ type: "reference", kind: "resource", referenceId }],
          },
        ],
      },
      expectation: {
        ...expectation,
        requiredResourceEvidence: [{ ...source, statementIncludes: "seven" }],
      },
      goldGraph: {
        ...goldGraph,
        decision: { ...goldGraph.decision, resourceSources: [source] },
        evidence: [
          {
            key: "spills",
            statement: "The trial had seven spills.",
            kind: "metric",
            sourceMessageIds: [],
            contributorMemberIds: [],
            resourceSources: [source],
          },
        ],
      },
    });
    const mappedSource = {
      referenceId: `reintersect:call:${mapId(call.callId)}`,
      partId: mapId(call.segmentId),
    };
    const mappedUrl = `https://app.reintersect.com/circles/test/conversation/${mapId("post-one")}/call/${mapId(call.callId)}/summary`;

    expect(mapped.conversation.references?.[0]).toMatchObject({
      referenceId: mappedSource.referenceId,
      identifier: `call:${mapId(call.callId)}`,
      callId: mapId(call.callId),
      url: mappedUrl,
      summaryContext: resource.summaryContext,
      parts: [
        {
          partId: mappedSource.partId,
          author: "Guest One",
          text: resource.parts[0].text,
          url: `${mappedUrl}?pane=transcript&segment=9&transcriptVersion=2`,
          call: {
            ...call,
            callId: mapId(call.callId),
            segmentId: mappedSource.partId,
            participantId: mapId(call.participantId),
          },
        },
        {
          partId: mapId("segment-two"),
          url: null,
          call: { segmentId: mapId("segment-two"), participantId: mapId(call.participantId) },
        },
      ],
    });
    expect(mapped.conversation.title[0]).toMatchObject({ referenceId: mappedSource.referenceId });
    expect(mapped.conversation.messages[0]?.content[0]).toMatchObject({
      referenceId: mappedSource.referenceId,
    });
    expect(mapped.conversation.members).toHaveLength(2);
    expect(mapped.conversation.members.map(({ memberId }) => memberId)).not.toContain(
      mapId(call.participantId),
    );
    expect(mapped.expectation.requiredResourceEvidence?.[0]).toEqual({
      ...mappedSource,
      statementIncludes: "seven",
    });
    expect(mapped.goldGraph?.decision.resourceSources).toEqual([mappedSource]);
    expect(mapped.goldGraph?.evidence[0]?.resourceSources).toEqual([mappedSource]);
    expect(mapped.goldGraph?.decision.sourceMessageIds).toEqual([mapId("reply-one")]);
  });

  it("preserves canonical resource IDs across segments, expectations, and gold while mapping internal references", () => {
    const referenceId = "web:https://example.com/guide";
    const resource = {
      referenceId,
      kind: "resource",
      provider: "web",
      identifier: "https://example.com/guide",
      url: "https://example.com/guide",
      label: "Guide",
      emoji: null,
      contextLabel: null,
      objectKind: "page",
      state: null,
      linkedToPost: true,
      parts: [],
      coverage: "complete",
      omittedKinds: [],
      capturedAt: conversation.referenceTime,
      unavailableReason: "empty",
    } as const;
    const source = { referenceId, partId: "body:v1" };
    const mapped = mapDecisionFixtureIdentifiers({
      name: "01-fixture",
      conversation: {
        ...conversation,
        references: [
          resource,
          {
            kind: "circle",
            referenceId: "circle-one",
            label: "Circle",
            emoji: null,
            contextLabel: null,
            description: null,
          },
        ],
        title: [{ type: "reference", kind: "resource", referenceId }],
        messages: [
          {
            ...conversation.messages[0],
            content: [
              { type: "reference", kind: "resource", referenceId },
              { type: "reference", kind: "circle", referenceId: "circle-one" },
            ],
          },
        ],
      },
      expectation: {
        ...expectation,
        requiredResourceEvidence: [{ ...source, statementIncludes: "guide" }],
      },
      goldGraph: { ...goldGraph, decision: { ...goldGraph.decision, resourceSources: [source] } },
    });

    expect(mapped.conversation.references?.[0]?.referenceId).toBe(referenceId);
    expect(mapped.conversation.title[0]).toMatchObject({ referenceId });
    expect(mapped.conversation.messages[0]?.content[0]).toMatchObject({ referenceId });
    expect(mapped.conversation.references?.[1]?.referenceId).toBe(
      deterministicDecisionEvalId("01-fixture", "circle-one"),
    );
    expect(mapped.conversation.messages[0]?.content[1]).toMatchObject({
      referenceId: deterministicDecisionEvalId("01-fixture", "circle-one"),
    });
    expect(mapped.expectation.requiredResourceEvidence?.[0]).toMatchObject(source);
    expect(mapped.goldGraph?.decision.resourceSources).toEqual([source]);
    expect(mapped.goldGraph?.decision.sourceMessageIds).toEqual([
      deterministicDecisionEvalId("01-fixture", "reply-one"),
    ]);
  });

  const mapped = mapDecisionFixtureIdentifiers({
    name: "01-fixture",
    conversation,
    expectation,
    goldGraph,
  });
  const memberTwo = deterministicDecisionEvalId("01-fixture", "member-two");
  const replyOne = deterministicDecisionEvalId("01-fixture", "reply-one");

  it("rewrites every conversation identifier consistently", () => {
    expect(mapped.conversation.conversationId).toMatch(/^[a-z][a-z0-9]{23}$/);
    expect(mapped.conversation.anchorMessageId).toBe(replyOne);
    expect(mapped.conversation.resolution?.resolverMemberId).toBe(
      deterministicDecisionEvalId("01-fixture", "member-one"),
    );
    expect(mapped.conversation.messages[1]?.messageId).toBe(replyOne);
    expect(mapped.conversation.messages[1]?.parentMessageId).toBe(
      deterministicDecisionEvalId("01-fixture", "post-one"),
    );
    expect(mapped.conversation.messages[1]?.authorMemberId).toBe(memberTwo);
    expect(mapped.conversation.memberNameMatches).toEqual([{ name: "Two", memberId: memberTwo }]);
    expect(mapped.conversation.messages[0]?.content[1]).toEqual({
      type: "personMention",
      memberId: memberTwo,
    });
    expect(mapped.conversation.messages[1]?.reactions).toEqual([
      {
        emoji: "👍",
        count: 2,
        memberIds: [deterministicDecisionEvalId("01-fixture", "member-one"), memberTwo],
      },
    ]);
    expect(mapped.conversation.messages[0]).not.toHaveProperty("reactions");
    expect(mapped.conversation.messages[0]?.content[0]).toEqual({
      type: "text",
      text: "We will proceed, ",
    });
  });

  it("keeps expectation and gold references aligned with the conversation", () => {
    expect(mapped.expectation.requiredActionItems[0]?.ownerMemberId).toBe(memberTwo);
    expect(mapped.goldGraph?.decision.sourceMessageIds).toEqual([replyOne]);
    expect(mapped.goldGraph?.decision.contributorMemberIds).toEqual([memberTwo]);
    expect(mapped.goldGraph?.actionItems[0]?.ownerMemberId).toBe(memberTwo);
    expect(mapped.goldGraph?.actionItems[0]?.ownershipSourceMessageIds).toEqual([replyOne]);
    expect(mapped.goldGraph?.actionItems[0]?.key).toBe("task");
    expect(mapped.goldGraph?.entities[0]?.sourceMessageIds).toEqual([
      deterministicDecisionEvalId("01-fixture", "post-one"),
    ]);
  });
});
