import { STATUS_LABEL_MAX_LENGTH } from "@reintersect/chat-structuring/contract";
import { StagedFailedLocalIdsSchema, StagedUploadsSchema } from "@reintersect/database/browser";
import {
  ChatNotificationModeSchema,
  CircleStatusIconSchema,
  ConversationPhaseSchema,
  ConversationStatusCauseSchema,
  Cuid2Schema,
  MessageFilingSchema,
  ProactiveCaseSchema,
  ProactiveFeedbackSchema,
  StatusCardTaskSchema,
  TeamKindSchema,
  UlidSchema,
} from "@reintersect/effect/schema";
import { Array, Schema } from "effect";
import { CreateCallArgsSchema } from "#mutations/calls";

export const CIRCLE_CHAT_PLACEMENT_LIMIT = 50;
export const CIRCLE_CHAT_UNMERGE_LIMIT = 1000;
export const CONVERSATION_TITLE_MAX_LENGTH = 200;
export const CIRCLE_STATUS_PROPOSALS_MAX = 3;
export const CIRCLE_STATUS_EXAMPLES_MIN = 3;
export const CIRCLE_STATUS_EXAMPLES_MAX = 10;
export const PHASE_WHY_MAX_LENGTH = 500;
export const OPEN_QUESTIONS_MAX = 20;
export const PROACTIVE_CITATIONS_MAX = 10;
export const PROACTIVE_MENTIONS_MAX = 3;

const SMALL_TALK = "smalltalk";
const NEW_CONVERSATION_PREFIX = "new:";

const MessageIdsSchema = Schema.Array(Schema.String).pipe(
  Schema.minItems(1),
  Schema.maxItems(CIRCLE_CHAT_PLACEMENT_LIMIT),
);

const ConversationTitleSchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(CONVERSATION_TITLE_MAX_LENGTH),
);

const MachineTitleSchema = Schema.Trim.pipe(Schema.maxLength(CONVERSATION_TITLE_MAX_LENGTH));

const StatusLabelSchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(CONVERSATION_TITLE_MAX_LENGTH),
);

const ProposedStatusLabelSchema = StatusLabelSchema.pipe(Schema.maxLength(STATUS_LABEL_MAX_LENGTH));

const WhySchema = Schema.NullOr(Schema.String.pipe(Schema.maxLength(PHASE_WHY_MAX_LENGTH)));

const TeamScopedSchema = { teamId: Schema.String };

export const SendChatMessageArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  id: Cuid2Schema,
  eventId: UlidSchema,
  createdAt: Schema.Int,
  content: Schema.Any,
  replyToMessageId: Schema.optional(Schema.String),
  postId: Schema.optional(Schema.String),
  postSubscriberId: Schema.optional(Cuid2Schema),
  uploadStaged: Schema.optional(Schema.Boolean),
  stagedUploads: Schema.optional(StagedUploadsSchema),
  queuedBehind: Schema.optional(Cuid2Schema),
});

export const PublishStagedChatMessageArgsSchema = Schema.Struct({
  messageId: Cuid2Schema,
  content: Schema.Any,
});

export const DropStagedChatMessageArgsSchema = Schema.Struct({
  messageId: Cuid2Schema,
});

export const MarkStagedChatMessageFailedArgsSchema = Schema.Struct({
  messageId: Cuid2Schema,
  failedLocalIds: StagedFailedLocalIdsSchema,
});

export const MarkChatReadArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  entryId: UlidSchema,
});

export const SetChatNotificationModeArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  mode: ChatNotificationModeSchema,
});

export const MoveMessagesArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  messageIds: MessageIdsSchema,
  toPostId: Schema.NullOr(Schema.String),
  correctionId: Cuid2Schema,
});

export const StartConversationArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  messageId: Schema.String,
  postId: Cuid2Schema,
  correctionId: Cuid2Schema,
});

export const MergeConversationsArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  sourcePostId: Schema.String,
  targetPostId: Schema.String,
  correctionId: Cuid2Schema,
}).pipe(
  Schema.filter(
    ({ sourcePostId, targetPostId }) =>
      sourcePostId !== targetPostId || "a conversation can't merge into itself",
  ),
);

export const UnmergeConversationArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  mergeCorrectionId: Cuid2Schema,
  messageIds: Schema.Array(Schema.String).pipe(Schema.maxItems(CIRCLE_CHAT_UNMERGE_LIMIT)),
  correctionId: Cuid2Schema,
});

export const SplitConversationArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  fromMessageId: Schema.String,
  newPostId: Cuid2Schema,
  title: Schema.optional(ConversationTitleSchema),
  correctionId: Cuid2Schema,
});

export const RenameConversationArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  title: ConversationTitleSchema,
  correctionId: Cuid2Schema,
});

export const SetConversationStatusArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  phase: ConversationPhaseSchema,
  circleStatusId: Schema.optional(Schema.NullOr(Schema.String)),
  changeId: Cuid2Schema,
  correctionId: Cuid2Schema,
});

export const DismissAgreedArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  dismissedAt: Schema.Int,
  correctionId: Cuid2Schema,
});

export const ConfirmAgreedArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  decisionRunId: Schema.String,
  resultDecisionId: Schema.String,
  correctionId: Cuid2Schema,
});

const StatusIconSchema = Schema.optional(Schema.NullOr(CircleStatusIconSchema));

export const ReviewStatusProposalArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  statusId: Schema.String,
  accept: Schema.Boolean,
  icon: StatusIconSchema,
});

export const RenameCircleStatusArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  statusId: Schema.String,
  label: StatusLabelSchema,
  icon: StatusIconSchema,
});

export const CreateCircleStatusArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  id: Cuid2Schema,
  phase: ConversationPhaseSchema,
  label: StatusLabelSchema,
  icon: StatusIconSchema,
});

export const RemoveCircleStatusArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  statusId: Schema.String,
});

export const DismissProactiveArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  proactiveId: Schema.String,
  feedback: Schema.optional(ProactiveFeedbackSchema),
  dismiss: Schema.optional(Schema.Boolean),
});

export const StartChatCallArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  entryId: UlidSchema,
  createdAt: Schema.Int,
  call: CreateCallArgsSchema,
}).pipe(
  Schema.filter(
    ({ teamId, call }) => call.teamId === teamId || "the call must belong to the same circle",
  ),
);

export const SetCircleKindArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  kind: TeamKindSchema,
});

export const PlacementTargetSchema = Schema.String.pipe(Schema.nonEmptyString());

export const isSmallTalkTarget = (target: string) => target === SMALL_TALK;

export const newConversationKey = (target: string) =>
  target.startsWith(NEW_CONVERSATION_PREFIX)
    ? target.slice(NEW_CONVERSATION_PREFIX.length)
    : undefined;

const OpenQuestionSchema = Schema.Struct({
  messageId: Schema.String,
  askedBy: Schema.String,
  addressedTo: Schema.Array(Schema.String),
});

export const OpenQuestionsSchema = Schema.Array(OpenQuestionSchema);

const CardUpdateSchema = Schema.Struct({
  postId: Schema.String,
  revision: Schema.Int,
  titleText: Schema.optional(MachineTitleSchema),
  whereStands: Schema.optional(Schema.NullOr(Schema.String)),
  lineShown: Schema.optional(Schema.Boolean),
  agreedStatement: Schema.optional(Schema.NullOr(Schema.String)),
  agreedMessageId: Schema.optional(Schema.NullOr(Schema.String)),
  agreedEvidenceMessageIds: Schema.optional(Schema.Array(Schema.String)),
  agreedProposalScore: Schema.optional(Schema.NullOr(Schema.Number.pipe(Schema.between(0, 1)))),
  openQuestions: Schema.optional(OpenQuestionsSchema.pipe(Schema.maxItems(OPEN_QUESTIONS_MAX))),
  engaged: Schema.optional(Schema.Literal(true)),
});

export type CardUpdate = typeof CardUpdateSchema.Type;

const PhaseChangeProvenanceSchema = Schema.Struct({
  cardTaskRequestKey: Schema.NullOr(Schema.String),
  cardTask: Schema.NullOr(StatusCardTaskSchema),
  confidence: Schema.NullOr(Schema.Number.pipe(Schema.between(0, 1))),
  promptVersion: Schema.NullOr(Schema.String),
  rulesVersion: Schema.NullOr(Schema.String),
});

const MachinePhaseChangeSchema = Schema.Struct({
  postId: Schema.String,
  phase: ConversationPhaseSchema,
  circleStatusId: Schema.optional(Schema.NullOr(Schema.String)),
  changeId: Cuid2Schema,
  evidenceAt: Schema.Int,
  cause: ConversationStatusCauseSchema,
  why: Schema.optional(WhySchema),
  whyMessageId: Schema.optional(Schema.NullOr(Schema.String)),
  evidenceMessageIds: Schema.optional(Schema.Array(Schema.String)),
  waitingOnMemberIds: Schema.optional(Schema.Array(Schema.String)),
  waitingOnRoom: Schema.optional(Schema.Boolean),
  provenance: Schema.optional(PhaseChangeProvenanceSchema),
});

export type MachinePhaseChange = typeof MachinePhaseChangeSchema.Type;

const NewConversationSchema = Schema.Struct({
  key: Schema.String.pipe(Schema.nonEmptyString()),
  postId: Cuid2Schema,
  titleText: MachineTitleSchema,
});

export type NewConversation = typeof NewConversationSchema.Type;

interface NewConversationTargets {
  readonly targets: ReadonlyArray<string>;
  readonly newConversations: ReadonlyArray<NewConversation>;
}

const definesEveryNewTarget = ({ targets, newConversations }: NewConversationTargets) =>
  Array.every(targets, (target) => {
    const key = newConversationKey(target);

    return (
      key === undefined || Array.some(newConversations, (conversation) => conversation.key === key)
    );
  }) || "every new conversation needs a definition";

const StructuringPlacementSchema = Schema.Struct({
  messageId: Schema.String,
  conversation: PlacementTargetSchema,
  expected: Schema.optional(
    Schema.Struct({ postId: Schema.NullOr(Schema.String), filing: MessageFilingSchema }),
  ),
});

export type StructuringPlacement = typeof StructuringPlacementSchema.Type;

export const ApplyStructuringArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  requestKey: Schema.String.pipe(Schema.nonEmptyString()),
  newConversations: Schema.Array(NewConversationSchema).pipe(
    Schema.maxItems(CIRCLE_CHAT_PLACEMENT_LIMIT),
  ),
  placements: Schema.Array(StructuringPlacementSchema).pipe(
    Schema.maxItems(CIRCLE_CHAT_PLACEMENT_LIMIT),
  ),
  cardUpdates: Schema.Array(CardUpdateSchema).pipe(Schema.maxItems(CIRCLE_CHAT_PLACEMENT_LIMIT)),
  phaseChanges: Schema.Array(MachinePhaseChangeSchema).pipe(
    Schema.maxItems(CIRCLE_CHAT_PLACEMENT_LIMIT),
  ),
}).pipe(
  Schema.filter(({ placements, newConversations }) =>
    definesEveryNewTarget({
      targets: Array.map(placements, ({ conversation }) => conversation),
      newConversations,
    }),
  ),
);

const TopicAttachmentFields = {
  newConversations: Schema.Array(NewConversationSchema).pipe(
    Schema.maxItems(CIRCLE_CHAT_PLACEMENT_LIMIT),
  ),
  topics: Schema.Array(
    Schema.Struct({
      index: Schema.Int.pipe(Schema.nonNegative()),
      conversation: PlacementTargetSchema,
      eventId: UlidSchema,
    }),
  ).pipe(Schema.maxItems(CIRCLE_CHAT_PLACEMENT_LIMIT)),
};

export const AttachCallTopicsArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  callId: Schema.String,
  ...TopicAttachmentFields,
  ownConversation: Schema.optional(
    Schema.Struct({
      postId: Schema.String,
      titleText: MachineTitleSchema.pipe(Schema.nonEmptyString()),
    }),
  ),
}).pipe(
  Schema.filter(({ topics, newConversations }) =>
    definesEveryNewTarget({
      targets: Array.map(topics, ({ conversation }) => conversation),
      newConversations,
    }),
  ),
);

export const AttachVoiceMemoTopicsArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  memoId: Schema.String,
  ...TopicAttachmentFields,
}).pipe(
  Schema.filter(({ topics, newConversations }) =>
    definesEveryNewTarget({
      targets: Array.map(topics, ({ conversation }) => conversation),
      newConversations,
    }),
  ),
);

const ProactiveMentionsSchema = Schema.Array(Schema.String).pipe(
  Schema.maxItems(PROACTIVE_MENTIONS_MAX),
);

export const PostProactiveArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  proactiveId: Cuid2Schema,
  messageId: Cuid2Schema,
  entryId: UlidSchema,
  createdAt: Schema.Int,
  content: Schema.Any,
  kind: ProactiveCaseSchema,
  postId: Schema.NullOr(Schema.String),
  decisionId: Schema.NullOr(Schema.String),
  relatedPostId: Schema.NullOr(Schema.String),
  citations: Schema.Array(Schema.String).pipe(Schema.maxItems(PROACTIVE_CITATIONS_MAX)),
  replyToMessageId: Schema.optional(Schema.String),
  anchorMessageId: Schema.optional(Schema.String),
  turnId: Schema.optional(Schema.String),
  mentionedMemberIds: Schema.optional(ProactiveMentionsSchema),
});

export const OpenSharedConversationArgsSchema = Schema.Struct({
  organizationId: Schema.String,
  homeTeamId: Schema.String,
  homePostId: Schema.String,
  otherTeamId: Schema.String,
  otherPostId: Schema.String,
  plannedPostId: Cuid2Schema,
  title: ConversationTitleSchema,
  opener: Schema.Any,
  mentionedMemberIds: ProactiveMentionsSchema,
  turnId: Schema.String,
  detectionId: Schema.String,
  pointerHome: Schema.Any,
  pointerOther: Schema.Any,
}).pipe(
  Schema.filter(
    ({ homePostId, otherPostId }) =>
      homePostId !== otherPostId || "a conversation can't overlap with itself",
  ),
);

export const ProposeStatusesArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  requestKey: Schema.String,
  proposals: Schema.Array(
    Schema.Struct({
      id: Cuid2Schema,
      phase: ConversationPhaseSchema,
      label: ProposedStatusLabelSchema,
      examplePostIds: Schema.Array(Schema.String).pipe(
        Schema.minItems(CIRCLE_STATUS_EXAMPLES_MIN),
        Schema.maxItems(CIRCLE_STATUS_EXAMPLES_MAX),
      ),
      position: Schema.Int,
    }),
  ).pipe(Schema.maxItems(CIRCLE_STATUS_PROPOSALS_MAX)),
});
