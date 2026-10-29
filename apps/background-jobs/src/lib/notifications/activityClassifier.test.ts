import type { ActivityFacts } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { ACTIVITY_KINDS, activityKindOf } from "./activityClassifier";
import { decodeActivityDataFields, EMPTY_ACTIVITY_FACTS } from "./activityFields";

const ME = "member-me";

const ADA = "member-ada";

const CHAT_FACTS: ActivityFacts = {
  ...EMPTY_ACTIVITY_FACTS,
  postId: Option.some("post-1"),
  circleKind: Option.some("chat"),
};

interface Case {
  readonly kind: string;
  readonly data: Record<string, unknown>;
  readonly facts?: ActivityFacts;
  readonly expected: Option.Option<{
    readonly subject: string;
    readonly tier: string;
    readonly reason: string;
    readonly verb: string | null;
    readonly target?: string | null;
  }>;
}

const placed = (
  subject: string,
  tier: string,
  reason: string,
  verb: string | null,
  target: string | null = null,
) => Option.some({ subject, tier, reason, verb, target });

const CASES: ReadonlyArray<Case> = [
  {
    kind: "conversation-waiting-on-you",
    data: { postId: "post-1", evidenceMessageId: "m-9", actor: { id: ADA } },
    facts: CHAT_FACTS,
    expected: placed("conversation:post-1", "needsYou", "waitingOnYou", "answer", "m-9"),
  },
  {
    kind: "person-mentioned-in-comment",
    data: { messageId: "m-3", actor: { id: ADA } },
    expected: placed("chatMessage:m-3", "needsYou", "mentioned", "reply", "m-3"),
  },
  {
    kind: "chat-inline-reply",
    data: { postId: "post-1", messageId: "m-4" },
    facts: CHAT_FACTS,
    expected: placed("conversation:post-1", "needsYou", "repliedToYou", "reply", "m-4"),
  },
  {
    kind: "conversation-agreed",
    data: { postId: "post-1", agreedMessageId: "m-5" },
    facts: CHAT_FACTS,
    expected: placed("conversation:post-1", "needsYou", "agreed", "makeDecision", "m-5"),
  },
  {
    kind: "new-post-activity",
    data: { postId: "post-1", firstReplyId: "m-6" },
    facts: { ...CHAT_FACTS, participantIds: [ME] },
    expected: placed("conversation:post-1", "worthKnowing", "inConversation", null, "m-6"),
  },
  {
    kind: "new-post-activity",
    data: { postId: "post-1" },
    facts: CHAT_FACTS,
    expected: Option.none(),
  },
  {
    kind: "new-post-activity",
    data: { postId: "post-1" },
    facts: { ...CHAT_FACTS, circleKind: Option.some("posts") },
    expected: placed("conversation:post-1", "worthKnowing", "followingCircle", null),
  },
  {
    kind: "agent-needs-attention",
    data: { conversationId: "chat-1", reason: "authorization" },
    expected: placed("agentChat:chat-1", "needsYou", "agentApproval", "approve"),
  },
  {
    kind: "agent-needs-attention",
    data: { conversationId: "chat-1", reason: "question" },
    expected: placed("agentChat:chat-1", "needsYou", "agentQuestion", "answer"),
  },
  {
    kind: "agent-task-outcome",
    data: { conversationId: "chat-1", outcome: "failed" },
    facts: { ...EMPTY_ACTIVITY_FACTS, turnStarterId: Option.some(ME) },
    expected: placed("agentChat:chat-1", "needsYou", "agentFailed", "retry"),
  },
  {
    kind: "agent-task-outcome",
    data: { conversationId: "chat-1", outcome: "failed" },
    facts: { ...EMPTY_ACTIVITY_FACTS, turnStarterId: Option.some(ADA) },
    expected: placed("agentChat:chat-1", "worthKnowing", "agentFailed", "retry"),
  },
  {
    kind: "agent-changes-ready",
    data: { conversationId: "chat-1" },
    facts: { ...EMPTY_ACTIVITY_FACTS, turnStarterId: Option.some(ME) },
    expected: placed("agentChat:chat-1", "needsYou", "agentChanges", "review"),
  },
  {
    kind: "agent-tool-approval",
    data: { conversationId: "chat-1", toolCallId: "tool-7" },
    expected: placed("agentChat:chat-1", "needsYou", "agentApproval", "approve", "tool-7"),
  },
  {
    kind: "call-started",
    data: { callId: "call-1" },
    facts: { ...EMPTY_ACTIVITY_FACTS, participantIds: [ME] },
    expected: placed("call:call-1", "needsYou", "callLive", "join"),
  },
  {
    kind: "call-started",
    data: { callId: "call-1" },
    facts: { ...EMPTY_ACTIVITY_FACTS, participantIds: [ADA] },
    expected: placed("call:call-1", "worthKnowing", "callLive", "join"),
  },
  {
    kind: "call-started",
    data: { callId: "call-1" },
    expected: placed("call:call-1", "needsYou", "callLive", "join"),
  },
  {
    kind: "call-started",
    data: { callId: "call-4", partnerMemberId: ADA, actor: { id: ADA } },
    expected: placed("dm:member-ada", "needsYou", "callLive", "join", "call-4"),
  },
  {
    kind: "connect-call-started",
    data: { callMirrorId: "mirror-1" },
    expected: placed("call:mirror-1", "needsYou", "callLive", "join"),
  },
  {
    kind: "new-direct-message",
    data: { messageId: "dm-3", actor: { id: ADA } },
    facts: { ...EMPTY_ACTIVITY_FACTS, mutedMemberIds: [ME] },
    expected: placed("dm:member-ada", "worthKnowing", "direct", "reply", "dm-3"),
  },
  {
    kind: "call-reminder",
    data: { callId: "call-1" },
    expected: placed("call:call-1", "needsYou", "callSoon", "join"),
  },
  {
    kind: "call-reminder",
    data: { callId: "call-4", partnerMemberId: ADA },
    expected: placed("dm:member-ada", "needsYou", "callSoon", "join", "call-4"),
  },
  {
    kind: "call-moved",
    data: { callId: "call-1" },
    expected: placed("call:call-1", "worthKnowing", "callMoved", "join"),
  },
  {
    kind: "call-moved",
    data: { callId: "call-4", partnerMemberId: ADA, actor: { id: ADA } },
    expected: placed("dm:member-ada", "worthKnowing", "callMoved", "join", "call-4"),
  },
  {
    kind: "call-summary-ready",
    data: { callId: "call-1" },
    expected: placed("call:call-1", "worthKnowing", "callSummary", "readRecap"),
  },
  {
    kind: "meeting-voices-unlabeled",
    data: { callId: "call-1" },
    expected: placed("call:call-1", "worthKnowing", "callSummary", "review"),
  },
  {
    kind: "external-promise-overdue",
    data: { personPromiseId: "person-promise-1" },
    expected: Option.none(),
  },
  {
    kind: "call-missed",
    data: { callId: "call-2", actor: { id: ADA } },
    expected: placed("dm:member-ada", "needsYou", "callMissed", "callBack", "call-2"),
  },
  {
    kind: "new-direct-message",
    data: { messageId: "dm-1", actor: { id: ADA } },
    expected: placed("dm:member-ada", "needsYou", "direct", "reply", "dm-1"),
  },
  {
    kind: "promise-due",
    data: { promiseId: "promise-1", overdue: false },
    expected: placed("promise:promise-1", "worthKnowing", "promiseDue", "markDone"),
  },
  {
    kind: "promise-due",
    data: { promiseId: "promise-1", overdue: true },
    expected: placed("promise:promise-1", "worthKnowing", "promiseOverdue", "markDone"),
  },
  {
    kind: "promise-due",
    data: { promiseId: "promise-1", overdue: false },
    facts: { ...EMPTY_ACTIVITY_FACTS, promiseDueNeedsYou: true },
    expected: placed("promise:promise-1", "needsYou", "promiseDue", "markDone"),
  },
  {
    kind: "promise-due",
    data: { promiseId: "promise-1", overdue: true },
    facts: { ...EMPTY_ACTIVITY_FACTS, promiseDueNeedsYou: true },
    expected: placed("promise:promise-1", "needsYou", "promiseOverdue", "markDone"),
  },
  {
    kind: "dm-agent-replied",
    data: { messageId: "dm-9", partnerMemberId: ADA },
    expected: placed("dm:member-ada", "needsYou", "agentAnswered", "reply", "dm-9"),
  },
  { kind: "dm-agent-replied", data: { messageId: "dm-9" }, expected: Option.none() },
  {
    kind: "conversation-moved-from-dm",
    data: { postId: "post-1", messageId: "m-1", circleId: "circle-1", actor: { id: ADA } },
    facts: CHAT_FACTS,
    expected: placed("conversation:post-1", "needsYou", "movedFromDm", null, "m-1"),
  },
  {
    kind: "move-requested",
    data: { moveRequestId: "move-1" },
    expected: placed("moveRequest:move-1", "needsYou", "moveRequested", "approve"),
  },
  {
    kind: "workspace-integration-needs-reconnect",
    data: { integrationId: "int-1" },
    expected: placed("integration:int-1", "needsYou", "integrationLost", "reconnect"),
  },
  {
    kind: "follow-up-due",
    data: { followUpKind: "noReplyBy", partnerMemberId: ADA, messageId: "dm-2" },
    expected: placed("dm:member-ada", "needsYou", "followUp", "reply", "dm-2"),
  },
  {
    kind: "follow-up-due",
    data: { followUpKind: "remindMe", postId: "post-1", messageId: "m-8" },
    facts: CHAT_FACTS,
    expected: placed("conversation:post-1", "needsYou", "followUp", "markDone", "m-8"),
  },
  {
    kind: "follow-up-due",
    data: { followUpKind: "remindMe", messageId: "m-9" },
    expected: placed("chatMessage:m-9", "needsYou", "followUp", "markDone", "m-9"),
  },
  {
    kind: "integration-block-notify",
    data: { circleId: "circle-1", postId: "post-1", replyId: "r-1", blockId: "block-1" },
    facts: CHAT_FACTS,
    expected: placed("conversation:post-1", "worthKnowing", "appActivity", null, "r-1"),
  },
  {
    kind: "integration-block-notify",
    data: { circleId: "circle-1", messageId: "m-7", blockId: "block-1" },
    expected: placed("chatMessage:m-7", "worthKnowing", "appActivity", null, "m-7"),
  },
  {
    kind: "integration-block-notify",
    data: { circleId: "circle-1", postId: "post-1", messageId: "m-8", blockId: "block-1" },
    facts: CHAT_FACTS,
    expected: placed("conversation:post-1", "worthKnowing", "appActivity", null, "m-8"),
  },
  {
    kind: "integration-block-notify",
    data: { messageId: "dm-3", partnerMemberId: ADA, blockId: "block-1" },
    expected: placed(`dm:${ADA}`, "worthKnowing", "appActivity", null, "dm-3"),
  },
  {
    kind: "story-mention",
    data: { storyId: "story-1", blockId: "block-1", actor: { id: ADA } },
    expected: placed("story:story-1", "needsYou", "mentioned", null),
  },
  { kind: "story-mention", data: { blockId: "block-1" }, expected: Option.none() },
  {
    kind: "story-agent-updated-your-text",
    data: { storyId: "story-1", revisionId: "revision-1" },
    expected: placed("story:story-1", "worthKnowing", "storyUpdated", null),
  },
  {
    kind: "story-agent-updated-your-text",
    data: { revisionId: "revision-1" },
    expected: Option.none(),
  },
  {
    kind: "story-thread-ready",
    data: { storyId: "story-1" },
    expected: placed("story:story-1", "worthKnowing", "storyWritten", null),
  },
  {
    kind: "story-thread-empty",
    data: { storyId: "story-1" },
    expected: placed("story:story-1", "worthKnowing", "storyNotFound", null),
  },
  {
    kind: "story-thread-failed",
    data: { storyId: "story-1" },
    expected: placed("story:story-1", "worthKnowing", "storyWriteFailed", null),
  },
  { kind: "story-thread-ready", data: {}, expected: Option.none() },
  { kind: "app-publish-requested", data: { requestId: "req-1" }, expected: Option.none() },
  { kind: "conversation-loop-changes", data: { circleId: "c-1" }, expected: Option.none() },
  { kind: "added-to-circle", data: { circleId: "c-1" }, expected: Option.none() },
  { kind: "workspace-model-account-lapsed", data: { authId: "auth-1" }, expected: Option.none() },
  { kind: "not-a-registered-kind", data: { postId: "post-1" }, expected: Option.none() },
];

describe("activity classifier", () => {
  it.each(CASES)("$kind places $data", ({ kind, data, facts = EMPTY_ACTIVITY_FACTS, expected }) => {
    const classification = activityKindOf(kind).classify({
      fields: decodeActivityDataFields(data),
      memberId: ME,
      facts,
    });

    expect(
      Option.map(classification, (placement) => ({
        subject: `${placement.subjectKind}:${placement.subjectId}`,
        tier: placement.tier,
        reason: placement.reason,
        verb: placement.verb,
        target: placement.target,
      })),
    ).toStrictEqual(Option.map(expected, (placement) => ({ target: null, ...placement })));
  });

  it("decides a placement for every registered kind", () => {
    expect(Object.keys(ACTIVITY_KINDS).length).toBeGreaterThan(30);
  });

  it("names whose turn an agent item is about, unless it was the member's own", () => {
    const actorFor = (memberId: string) =>
      Option.map(
        activityKindOf("agent-tool-approval").classify({
          fields: decodeActivityDataFields({ conversationId: "chat-1" }),
          memberId,
          facts: { ...EMPTY_ACTIVITY_FACTS, turnStarterId: Option.some(ADA) },
        }),
        ({ actorId }) => actorId,
      );

    expect(actorFor(ME)).toStrictEqual(Option.some(ADA));
    expect(actorFor(ADA)).toStrictEqual(Option.some(null));
  });

  it("clears the sender's own DM item when they send one", () => {
    const refs = ACTIVITY_KINDS["new-direct-message"].actorRefs?.({
      actorId: ME,
      memberIds: [ADA],
    });

    expect(refs).toStrictEqual([{ memberId: ME, subjectKey: `dm:${ADA}` }]);
  });

  it("keys ringing and missed calls to the same source so the miss replaces the ring", () => {
    const fields = decodeActivityDataFields({ callId: "call-3", actor: { id: ADA } });
    const ringing = ACTIVITY_KINDS["call-ringing"].classify({
      fields,
      memberId: ME,
      facts: EMPTY_ACTIVITY_FACTS,
    });
    const missed = ACTIVITY_KINDS["call-missed"].classify({
      fields,
      memberId: ME,
      facts: EMPTY_ACTIVITY_FACTS,
    });

    expect(Option.flatMap(ringing, ({ sourceKey }) => sourceKey)).toStrictEqual(
      Option.some("call:call-3"),
    );
    expect(Option.flatMap(missed, ({ sourceKey }) => sourceKey)).toStrictEqual(
      Option.some("call:call-3"),
    );
  });

  it("files Reintersect's DM answer under its own source on the DM, with nobody named", () => {
    const answered = ACTIVITY_KINDS["dm-agent-replied"].classify({
      fields: decodeActivityDataFields({ messageId: "dm-9", partnerMemberId: ADA }),
      memberId: ME,
      facts: EMPTY_ACTIVITY_FACTS,
    });

    expect(Option.flatMap(answered, ({ sourceKey }) => sourceKey)).toStrictEqual(
      Option.some(`agentAnswered:${ADA}`),
    );
    expect(Option.map(answered, ({ actorId }) => actorId)).toStrictEqual(Option.some(null));
  });
});
