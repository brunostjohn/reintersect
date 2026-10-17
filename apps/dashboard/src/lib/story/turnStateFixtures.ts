import type {
  AppStreamActivity,
  AppStreamActivitySource,
  ConversationTurnState,
  ConversationTurnStateSource,
  MemberPresence,
  MemberPresenceSource,
  PostCounts,
  PostCountsSource,
  TeamHead,
  TeamHeadSource,
  TeamMemberReadState,
  TeamMemberReadStateSource,
} from "@reintersect/zero/helpers";

export const LEGACY_IDLE_TURN = {
  legacyOngoingStreamId: null,
  legacyGenerationRequestedAt: null,
  legacyGenerationRequestedById: null,
  legacyHasError: false,
  legacyQueuePausedAt: null,
  legacyEventCount: 0,
  legacyMessageCount: 0,
  legacyTodos: null,
  legacyTodoListVersion: null,
  legacyTodoListCompletedAt: null,
} satisfies Omit<ConversationTurnStateSource, "state">;

const IDLE_TURN: ConversationTurnState = {
  ongoingStreamId: null,
  generationRequestedAt: null,
  generationRequestedById: null,
  hasError: false,
  queuePausedAt: null,
  eventCount: 0,
  messageCount: 0,
  todos: null,
  todoListVersion: null,
  todoListCompletedAt: null,
};

interface TurnStateFixtureOptions extends Partial<ConversationTurnState> {
  readonly id: string;
  readonly updatedAt?: number;
}

export const turnStateFixture = ({ id, updatedAt = 0, ...turn }: TurnStateFixtureOptions) =>
  ({
    ...LEGACY_IDLE_TURN,
    state: { ...IDLE_TURN, ...turn, id, updatedAt },
  }) satisfies ConversationTurnStateSource;

interface PostCountsFixtureOptions
  extends Partial<Pick<PostCounts, "commentCount" | "eventCount" | "appEventCount">> {
  readonly id: string;
  readonly lastAppEventAt?: number | null;
  readonly lastAppActivityAt?: number | null;
  readonly updatedAt?: number;
}

export const postCountsFixture = ({
  id,
  commentCount = 0,
  eventCount = commentCount,
  appEventCount = 0,
  lastAppEventAt = null,
  lastAppActivityAt = null,
  updatedAt = lastAppEventAt ?? 0,
}: PostCountsFixtureOptions) =>
  ({
    lastAppActivityAt,
    legacyCommentCount: commentCount,
    legacyEventCount: eventCount,
    legacyAppEventCount: appEventCount,
    counts: { id, commentCount, eventCount, appEventCount, lastAppEventAt, updatedAt },
  }) satisfies PostCountsSource & { readonly lastAppActivityAt: number | null };

interface AppStreamActivityFixtureOptions extends Partial<AppStreamActivity> {
  readonly id: string;
  readonly updatedAt?: number;
}

export const appStreamActivityFixture = ({
  id,
  lastEventAt = null,
  eventCount = 0,
  updatedAt = lastEventAt ?? 0,
}: AppStreamActivityFixtureOptions) =>
  ({
    legacyLastEventAt: lastEventAt,
    legacyEventCount: eventCount,
    activity: { id, lastEventAt, eventCount, updatedAt },
  }) satisfies AppStreamActivitySource;

interface TeamHeadFixtureOptions extends Partial<TeamHead> {
  readonly id: string;
  readonly createdAt?: number;
  readonly updatedAt?: number;
}

export const teamHeadFixture = ({
  id,
  latestStreamEntryId = null,
  latestActivityId = null,
  postCount = 0,
  eventCount = 0,
  createdAt = 0,
  updatedAt = createdAt,
}: TeamHeadFixtureOptions) =>
  ({
    legacyLatestStreamEntryId: latestStreamEntryId,
    legacyLatestActivityId: latestActivityId,
    legacyPostCount: postCount,
    legacyEventCount: eventCount,
    head: {
      id,
      latestStreamEntryId,
      latestActivityId,
      postCount,
      eventCount,
      createdAt,
      updatedAt,
    },
  }) satisfies TeamHeadSource;

interface ReadStateFixtureOptions extends Partial<TeamMemberReadState> {
  readonly id: string;
  readonly updatedAt?: number;
}

export const readStateFixture = ({
  id,
  chatReadEntryId = null,
  lastSeenActivityId = null,
  updatedAt = 0,
}: ReadStateFixtureOptions) =>
  ({
    legacyChatReadEntryId: chatReadEntryId,
    legacyLastSeenActivityId: lastSeenActivityId,
    readState: { id, chatReadEntryId, lastSeenActivityId, updatedAt },
  }) satisfies TeamMemberReadStateSource;

interface PresenceFixtureOptions extends Partial<MemberPresence> {
  readonly id: string;
  readonly updatedAt?: number;
}

export const presenceFixture = ({
  id,
  presenceOverride = null,
  presenceOverrideUntil = null,
  customStatusEmoji = null,
  customStatusText = null,
  customStatusUntil = null,
  inCallSince = null,
  updatedAt = 0,
}: PresenceFixtureOptions) => {
  const fields = {
    presenceOverride,
    presenceOverrideUntil,
    customStatusEmoji,
    customStatusText,
    customStatusUntil,
    inCallSince,
  };

  return {
    legacyPresenceOverride: presenceOverride,
    legacyPresenceOverrideUntil: presenceOverrideUntil,
    legacyCustomStatusEmoji: customStatusEmoji,
    legacyCustomStatusText: customStatusText,
    legacyCustomStatusUntil: customStatusUntil,
    legacyInCallSince: inCallSince,
    presence: { id, ...fields, updatedAt },
  } satisfies MemberPresenceSource;
};
