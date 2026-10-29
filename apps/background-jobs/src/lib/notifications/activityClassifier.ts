import type { ActivitySubjectRef } from "#activity/rows";
import type { NotificationIds } from "#notificationsList";
import type { ActivityDataFields } from "./activityFields";
import type { ActivityClassification, ActivityFactSource, ActivityFacts } from "./types";
import {
  type ActivityReason,
  type ActivitySubjectKind,
  type ActivityTier,
  type ActivityVerb,
  activitySubjectKey,
} from "@reintersect/effect/schema";
import { Array, Option, pipe } from "effect";
import { actorOf, fieldOf } from "./activityFields";

export interface ActivityClassifyInput {
  readonly fields: ActivityDataFields;
  readonly memberId: string;
  readonly facts: ActivityFacts;
}

type ActivityClassifier = (input: ActivityClassifyInput) => Option.Option<ActivityClassification>;

export interface ActivityActorRefsInput {
  readonly actorId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export interface ActivityKind {
  readonly facts: ActivityFactSource;
  readonly classify: ActivityClassifier;
  readonly actorRefs?: (input: ActivityActorRefsInput) => ReadonlyArray<ActivitySubjectRef>;
}

interface Placement {
  readonly reason: ActivityReason;
  readonly tier: ActivityTier;
  readonly verb: ActivityVerb | null;
  readonly target?: (fields: ActivityDataFields) => string | null | undefined;
}

interface Subject {
  readonly kind: ActivitySubjectKind;
  readonly id: string;
}

const NONE: ActivityKind = { facts: "none", classify: () => Option.none() };

const classified = (
  subject: Subject,
  placement: Placement,
  fields: ActivityDataFields,
): ActivityClassification => ({
  subjectKind: subject.kind,
  subjectId: subject.id,
  reason: placement.reason,
  tier: placement.tier,
  verb: placement.verb,
  target: placement.target?.(fields) ?? null,
  actorId: actorOf(fields),
  sourceKey: Option.none(),
});

const conversationSubject = ({ fields, facts }: ActivityClassifyInput) =>
  pipe(
    Option.orElse(facts.postId, () => fieldOf(fields.postId)),
    Option.map((id): Subject => ({ kind: "conversation", id })),
    Option.orElse(() =>
      Option.map(fieldOf(fields.messageId), (id): Subject => ({ kind: "chatMessage", id })),
    ),
  );

const subjectFrom =
  (
    subjectKind: ActivitySubjectKind,
    pick: (fields: ActivityDataFields) => string | null | undefined,
  ) =>
  ({ fields }: ActivityClassifyInput) =>
    Option.map(fieldOf(pick(fields)), (id): Subject => ({ kind: subjectKind, id }));

const agentSubject = subjectFrom("agentChat", ({ conversationId }) => conversationId);

const callSubject = subjectFrom("call", ({ callId }) => callId);

const mirrorCallSubject = subjectFrom("call", ({ callMirrorId }) => callMirrorId);

const storySubject = subjectFrom("story", ({ storyId }) => storyId);

const conversation =
  (placement: Placement): ActivityClassifier =>
  (input) =>
    Option.map(conversationSubject(input), (subject) =>
      classified(subject, placement, input.fields),
    );

const on =
  (subjectOf: (input: ActivityClassifyInput) => Option.Option<Subject>, placement: Placement) =>
  (input: ActivityClassifyInput) =>
    Option.map(subjectOf(input), (subject) => classified(subject, placement, input.fields));

const isTurnStarter = ({ memberId, facts }: ActivityClassifyInput) =>
  Option.contains(facts.turnStarterId, memberId);

const starterTier = (input: ActivityClassifyInput): ActivityTier =>
  isTurnStarter(input) ? "needsYou" : "worthKnowing";

const callStartedTier = ({ facts, memberId }: ActivityClassifyInput): ActivityTier =>
  Array.isEmptyReadonlyArray(facts.participantIds) || Array.contains(facts.participantIds, memberId)
    ? "needsYou"
    : "worthKnowing";

const conversationActivity: ActivityClassifier = (input) => {
  if (Array.contains(input.facts.participantIds, input.memberId)) {
    return conversation({
      reason: "inConversation",
      tier: "worthKnowing",
      verb: null,
      target: ({ firstReplyId }) => firstReplyId,
    })(input);
  }

  if (!Option.contains(input.facts.circleKind, "posts")) return Option.none();

  return conversation({ reason: "followingCircle", tier: "worthKnowing", verb: null })(input);
};

const agentNeedsAttention: ActivityClassifier = (input) =>
  input.fields.reason === "authorization"
    ? on(agentSubject, { reason: "agentApproval", tier: "needsYou", verb: "approve" })(input)
    : on(agentSubject, { reason: "agentQuestion", tier: "needsYou", verb: "answer" })(input);

const agentTaskOutcome: ActivityClassifier = (input) =>
  input.fields.outcome === "failed"
    ? on(agentSubject, { reason: "agentFailed", tier: starterTier(input), verb: "retry" })(input)
    : on(agentSubject, { reason: "agentDone", tier: "worthKnowing", verb: "openChat" })(input);

const directMessage: ActivityClassifier = (input) =>
  pipe(
    fieldOf(input.fields.senderMemberId ?? actorOf(input.fields)),
    Option.map((senderId) => ({
      ...classified(
        { kind: "dm", id: senderId },
        {
          reason: "direct",
          tier: Array.contains(input.facts.mutedMemberIds, input.memberId)
            ? "worthKnowing"
            : "needsYou",
          verb: "reply",
          target: ({ messageId }) => messageId,
        },
        input.fields,
      ),
      actorId: senderId,
      sourceKey: Option.some(`direct:${senderId}`),
    })),
  );

const dmCall =
  (placement: Placement): ActivityClassifier =>
  (input) =>
    Option.map(
      Option.all({
        callerId: Option.fromNullable(actorOf(input.fields)),
        callId: fieldOf(input.fields.callId),
      }),
      ({ callerId, callId }) => ({
        ...classified({ kind: "dm", id: callerId }, placement, input.fields),
        target: callId,
        sourceKey: Option.some(`call:${callId}`),
      }),
    );

const pairCall =
  (placement: Placement): ActivityClassifier =>
  ({ fields }) =>
    Option.map(
      Option.all({
        partnerId: fieldOf(fields.partnerMemberId),
        callId: fieldOf(fields.callId),
      }),
      ({ partnerId, callId }) => ({
        ...classified({ kind: "dm", id: partnerId }, placement, fields),
        actorId: partnerId,
        target: callId,
      }),
    );

const followUpDue: ActivityClassifier = (input) => {
  const { fields } = input;
  const placement: Placement = {
    reason: "followUp",
    tier: "needsYou",
    verb: fields.followUpKind === "remindMe" ? "markDone" : "reply",
    target: ({ messageId }) => messageId,
  };

  return Option.match(fieldOf(fields.partnerMemberId), {
    onNone: () => conversation(placement)(input),
    onSome: (partnerId) =>
      Option.some({
        ...classified({ kind: "dm", id: partnerId }, placement, fields),
        actorId: partnerId,
      }),
  });
};

const promiseDue: ActivityClassifier = (input) =>
  on(
    subjectFrom("promise", ({ promiseId }) => promiseId),
    {
      reason: input.fields.overdue === true ? "promiseOverdue" : "promiseDue",
      tier: input.facts.promiseDueNeedsYou ? "needsYou" : "worthKnowing",
      verb: "markDone",
    },
  )(input);

const dmAgentReply: ActivityClassifier = ({ fields }) =>
  Option.map(fieldOf(fields.partnerMemberId), (partnerId) => ({
    ...classified(
      { kind: "dm", id: partnerId },
      {
        reason: "agentAnswered",
        tier: "needsYou",
        verb: "reply",
        target: ({ messageId }) => messageId,
      },
      fields,
    ),
    sourceKey: Option.some(`agentAnswered:${partnerId}`),
  }));

const integrationBlockActivity: ActivityClassifier = (input) =>
  Option.match(fieldOf(input.fields.partnerMemberId), {
    onNone: () =>
      conversation({
        reason: "appActivity",
        tier: "worthKnowing",
        verb: null,
        target: ({ replyId, messageId }) => replyId ?? messageId,
      })(input),
    onSome: (partnerId) =>
      Option.some(
        classified(
          { kind: "dm", id: partnerId },
          {
            reason: "appActivity",
            tier: "worthKnowing",
            verb: null,
            target: ({ messageId }) => messageId,
          },
          input.fields,
        ),
      ),
  });

const kind = (facts: ActivityFactSource, classify: ActivityClassifier): ActivityKind => ({
  facts,
  classify,
});

const conversationKind = (placement: Placement) => kind("conversation", conversation(placement));

const withTurnStarter =
  (classify: ActivityClassifier): ActivityClassifier =>
  (input) =>
    Option.map(classify(input), (classification) => ({
      ...classification,
      actorId:
        classification.actorId ??
        pipe(
          input.facts.turnStarterId,
          Option.filter((starterId) => starterId !== input.memberId),
          Option.getOrNull,
        ),
    }));

const agentChatKind = (classify: ActivityClassifier) =>
  kind("agentChat", withTurnStarter(classify));

const agentPlacementKind = (placement: Placement) => agentChatKind(on(agentSubject, placement));

const callKind = (placement: Placement) => kind("call", on(callSubject, placement));

const plannedCallKind = (placement: Placement) =>
  kind("call", (input) =>
    Option.orElse(pairCall(placement)(input), () => on(callSubject, placement)(input)),
  );

const mirrorCallKind = (placement: Placement) => kind("none", on(mirrorCallSubject, placement));

export const ACTIVITY_KINDS: Readonly<Record<NotificationIds, ActivityKind>> = {
  "added-to-circle": NONE,
  "agent-changes-ready": agentChatKind((input) =>
    on(agentSubject, { reason: "agentChanges", tier: starterTier(input), verb: "review" })(input),
  ),
  "agent-conversation-initiated": agentPlacementKind({
    reason: "agentStarted",
    tier: "worthKnowing",
    verb: "openChat",
  }),
  "agent-conversation-shared": agentPlacementKind({
    reason: "agentShared",
    tier: "worthKnowing",
    verb: "openChat",
  }),
  "agent-needs-attention": agentChatKind(agentNeedsAttention),
  "agent-task-outcome": agentChatKind(agentTaskOutcome),
  "agent-tool-approval": agentPlacementKind({
    reason: "agentApproval",
    tier: "needsYou",
    verb: "approve",
    target: ({ toolCallId }) => toolCallId,
  }),
  "app-publish-requested": NONE,
  "app-stream-activity": kind(
    "appStream",
    on(
      subjectFrom("appStream", ({ appStreamId }) => appStreamId),
      { reason: "appActivity", tier: "worthKnowing", verb: "openApp" },
    ),
  ),
  "call-missed": kind("none", dmCall({ reason: "callMissed", tier: "needsYou", verb: "callBack" })),
  "call-moved": plannedCallKind({ reason: "callMoved", tier: "worthKnowing", verb: "join" }),
  "call-nudge": callKind({ reason: "callLive", tier: "needsYou", verb: "join" }),
  "call-recap-send": callKind({ reason: "callRecapToSend", tier: "needsYou", verb: "sendRecap" }),
  "call-reminder": plannedCallKind({ reason: "callSoon", tier: "needsYou", verb: "join" }),
  "call-ringing": kind("none", dmCall({ reason: "callLive", tier: "needsYou", verb: "join" })),
  "call-scheduled": callKind({ reason: "callScheduled", tier: "worthKnowing", verb: "join" }),
  "call-started": kind("call", (input) =>
    Option.orElse(pairCall({ reason: "callLive", tier: "needsYou", verb: "join" })(input), () =>
      on(callSubject, { reason: "callLive", tier: callStartedTier(input), verb: "join" })(input),
    ),
  ),
  "call-summary-ready": callKind({
    reason: "callSummary",
    tier: "worthKnowing",
    verb: "readRecap",
  }),
  "chat-inline-reply": conversationKind({
    reason: "repliedToYou",
    tier: "needsYou",
    verb: "reply",
    target: ({ messageId }) => messageId,
  }),
  "connect-call-started": mirrorCallKind({ reason: "callLive", tier: "needsYou", verb: "join" }),
  "connect-call-summary-ready": mirrorCallKind({
    reason: "callSummary",
    tier: "worthKnowing",
    verb: "readRecap",
  }),
  "connect-conversion-reminder": NONE,
  "conversation-agreed": conversationKind({
    reason: "agreed",
    tier: "needsYou",
    verb: "makeDecision",
    target: ({ agreedMessageId }) => agreedMessageId,
  }),
  "conversation-loop-changes": NONE,
  "conversation-moved-from-dm": conversationKind({
    reason: "movedFromDm",
    tier: "needsYou",
    verb: null,
    target: ({ messageId }) => messageId,
  }),
  "conversation-waiting-on-you": conversationKind({
    reason: "waitingOnYou",
    tier: "needsYou",
    verb: "answer",
    target: ({ evidenceMessageId }) => evidenceMessageId,
  }),
  "counterpart-promise-overdue": kind(
    "none",
    on(
      subjectFrom("promise", ({ memoryId }) => memoryId),
      { reason: "promiseTheirs", tier: "worthKnowing", verb: "nudge" },
    ),
  ),
  "dm-agent-replied": kind("none", dmAgentReply),
  "external-promise-overdue": NONE,
  "follow-up-due": kind("conversation", followUpDue),
  "integration-block-notify": kind("conversation", integrationBlockActivity),
  "meeting-voices-unlabeled": callKind({
    reason: "callSummary",
    tier: "worthKnowing",
    verb: "review",
  }),
  "move-requested": kind(
    "none",
    on(
      subjectFrom("moveRequest", ({ moveRequestId }) => moveRequestId),
      { reason: "moveRequested", tier: "needsYou", verb: "approve" },
    ),
  ),
  "new-circle-post": conversationKind({
    reason: "followingCircle",
    tier: "worthKnowing",
    verb: null,
  }),
  "new-direct-message": {
    facts: "directMessage",
    classify: directMessage,
    actorRefs: ({ actorId, memberIds }) =>
      Array.map(memberIds, (recipientId) => ({
        memberId: actorId,
        subjectKey: activitySubjectKey("dm", recipientId),
      })),
  },
  "new-post-activity": kind("conversationParticipants", conversationActivity),
  "person-mentioned-in-comment": conversationKind({
    reason: "mentioned",
    tier: "needsYou",
    verb: "reply",
    target: ({ replyId, messageId }) => replyId ?? messageId,
  }),
  "person-mentioned-in-post": conversationKind({
    reason: "mentioned",
    tier: "needsYou",
    verb: "reply",
  }),
  "poll-closed": conversationKind({
    reason: "inConversation",
    tier: "worthKnowing",
    verb: null,
    target: ({ replyId }) => replyId,
  }),
  "post-decided": conversationKind({
    reason: "decided",
    tier: "worthKnowing",
    verb: "readDecision",
  }),
  "promise-due": kind("promise", promiseDue),
  "story-agent-updated-your-text": kind(
    "story",
    on(storySubject, { reason: "storyUpdated", tier: "worthKnowing", verb: null }),
  ),
  "story-mention": kind(
    "story",
    on(storySubject, { reason: "mentioned", tier: "needsYou", verb: null }),
  ),
  "story-thread-empty": kind(
    "story",
    on(storySubject, { reason: "storyNotFound", tier: "worthKnowing", verb: null }),
  ),
  "story-thread-failed": kind(
    "story",
    on(storySubject, { reason: "storyWriteFailed", tier: "worthKnowing", verb: null }),
  ),
  "story-thread-ready": kind(
    "story",
    on(storySubject, { reason: "storyWritten", tier: "worthKnowing", verb: null }),
  ),
  "workspace-integration-needs-reconnect": kind(
    "none",
    on(
      subjectFrom("integration", ({ integrationId }) => integrationId),
      { reason: "integrationLost", tier: "needsYou", verb: "reconnect" },
    ),
  ),
  "workspace-model-account-lapsed": NONE,
};

const isRegisteredKind = (notificationType: string): notificationType is NotificationIds =>
  Object.hasOwn(ACTIVITY_KINDS, notificationType);

export const activityKindOf = (notificationType: string): ActivityKind =>
  isRegisteredKind(notificationType) ? ACTIVITY_KINDS[notificationType] : NONE;
