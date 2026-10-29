import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import {
  type StoryPhase,
  StoryPhaseSchema,
  StorySourceKindSchema,
} from "@reintersect/effect/schema";
import { STORY_MESSAGE_RUN_MAX_MESSAGES } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Match, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  commentReactions,
  currentMemory,
  othersStoryPhaseChanges,
  paginate,
  passesStoryGate,
  readableMessage,
  readableNarrowedStory,
  readableStory,
  readableStoryRow,
  type SessionCtx,
  STORY_UNREAD_LIMIT,
  storyHistoryRevisions,
  WithPagination,
  withActorIdentity,
  withStoryReadSignals,
} from "#helpers/index";
import { ilikeContains, SearchTermSchema } from "#helpers/search";
import { voiceMemoPreviews } from "#helpers/voiceMemo";
import { workspacePerson } from "#queries/persons";

export const STORY_PHASE_CHANGE_LIMIT = 50;

export const STORY_MOMENTS_LIMIT = 200;

export const STORY_TIMELINE_STORIES_LIMIT = 50;

export const STORY_SETTLED_LIMIT = 50;

export const STORY_FOR_CONVERSATION_LIMIT = 20;

export const STORY_REACTIONS_LIMIT = 1000;

export const STORY_WAITING_PEOPLE_LIMIT = 20;

const STORY_PAGE_ORDER = ["phaseRank", "lastActivityAt", "id"] as const;

const STORY_SOURCE_ORDER = ["lastActivityAt", "id"] as const;

const STORY_REVISION_ORDER = ["at", "id"] as const;

const STORY_MOMENT_ORDER = ["occurredAt", "id"] as const;

const StoryArgs = Schema.Struct({ storyId: Schema.String });

const StoryListViewSchema = Schema.Literal("live", "dismissed");

export type StoryListView = typeof StoryListViewSchema.Type;

const StoryListArgs = Schema.Struct({
  view: Schema.optional(StoryListViewSchema),
  q: Schema.optional(SearchTermSchema),
  phase: Schema.optional(StoryPhaseSchema),
});

interface StoryListOptions {
  readonly view?: StoryListView;
  readonly q?: string;
  readonly phase?: StoryPhase;
}

const liveStory = <TReturn, TPinned extends string = never>(
  story: Query<"story", LiveSchema, TReturn, TPinned>,
) =>
  story
    .where("dismissedAt", "IS", null)
    .where("mergedIntoStoryId", "IS", null)
    .where("archivedAt", "IS", null);

const storyListRows = (ctx: SessionCtx, { view = "live", q, phase }: StoryListOptions) => {
  const readable = withStoryReadSignals(ctx)(readableStory(ctx)(builder.story)).related(
    "phaseChanges",
    (change) => change.orderBy("at", "desc").orderBy("id", "desc").limit(STORY_PHASE_CHANGE_LIMIT),
  );
  const listed = Match.value(view).pipe(
    Match.when("live", () => liveStory(readable)),
    Match.when("dismissed", () =>
      readable.where("dismissedAt", "IS NOT", null).where("mergedIntoStoryId", "IS", null),
    ),
    Match.exhaustive,
  );
  const phased = phase === undefined ? listed : listed.where("phase", "=", phase);

  return q === undefined ? phased : phased.where("title", "ILIKE", ilikeContains(q));
};

const narrowedStory = (ctx: SessionCtx, storyId: string) =>
  readableNarrowedStory(ctx)(builder.story.where("id", "=", storyId));

const activeSources = (ctx: SessionCtx, storyId: string) =>
  builder.storySource
    .where("storyId", "=", storyId)
    .where("state", "=", "active")
    .where(readableStoryRow(ctx));

export const storyQueries = {
  page: defineQuery(
    StoryListArgs.pipe(WithPagination()),
    ({ args: { view, q, phase, dir, limit, start }, ctx }) =>
      paginate(storyListRows(ctx, { view, q, phase }), {
        dir,
        limit,
        start,
        orderBy: STORY_PAGE_ORDER,
      }),
  ),
  row: defineQuery(
    Schema.extend(StoryListArgs, Schema.Struct({ id: Schema.String })),
    ({ args: { view, q, phase, id }, ctx }) =>
      storyListRows(ctx, { view, q, phase }).where("id", "=", id).one(),
  ),
  byId: defineQuery(StoryArgs, ({ args: { storyId }, ctx }) =>
    narrowedStory(ctx, storyId).related("state").one(),
  ),
  readState: defineQuery(StoryArgs, ({ args: { storyId }, ctx }) =>
    withStoryReadSignals(ctx)(narrowedStory(ctx, storyId))
      .related("phaseChanges", (change) => othersStoryPhaseChanges(ctx)(change).limit(1))
      .one(),
  ),
  unreadCount: defineQuery(Schema.Undefined, ({ ctx }) =>
    withStoryReadSignals(ctx)(liveStory(readableStory(ctx)(builder.story)))
      .related("phaseChanges", (change) => othersStoryPhaseChanges(ctx)(change).limit(1))
      .orderBy("lastActivityAt", "desc")
      .orderBy("id", "desc")
      .limit(STORY_UNREAD_LIMIT),
  ),
  reader: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.member.where("id", "=", ctx.memberId).where("organizationId", "=", ctx.orgId).one(),
  ),
  reference: defineQuery(StoryArgs, ({ args: { storyId }, ctx }) =>
    narrowedStory(ctx, storyId).related("audienceTeam").one(),
  ),
  waitingPeople: defineQuery(
    Schema.Struct({
      personIds: Schema.Array(Schema.String).pipe(Schema.maxItems(STORY_WAITING_PEOPLE_LIMIT)),
    }),
    ({ args: { personIds }, ctx }) =>
      workspacePerson(ctx)(builder.person.where("id", "IN", [...personIds]))
        .orderBy("normalizedName", "asc")
        .orderBy("id", "asc")
        .limit(STORY_WAITING_PEOPLE_LIMIT)
        .related("member", (member) => member.related("user")),
  ),
  sources: defineQuery(
    Schema.Struct({
      storyId: Schema.String,
      kind: Schema.optional(StorySourceKindSchema),
    }).pipe(WithPagination()),
    ({ args: { storyId, kind, dir, limit, start }, ctx }) => {
      const sources = activeSources(ctx, storyId);

      return paginate(kind === undefined ? sources : sources.where("kind", "=", kind), {
        dir,
        limit,
        start,
        orderBy: STORY_SOURCE_ORDER,
      });
    },
  ),
  timelineMoments: defineQuery(
    Schema.Struct({
      storyIds: Schema.Array(Schema.String).pipe(Schema.maxItems(STORY_TIMELINE_STORIES_LIMIT)),
      from: Schema.Number,
      to: Schema.Number,
    }),
    ({ args: { storyIds, from, to }, ctx }) =>
      readableNarrowedStory(ctx)(builder.story.where("id", "IN", [...storyIds])).related(
        "sources",
        (source) =>
          source
            .where("state", "=", "active")
            .where("momentKind", "IS NOT", null)
            .where("occurredAt", ">=", from)
            .where("occurredAt", "<=", to)
            .where(passesStoryGate(ctx))
            .orderBy("occurredAt", "asc")
            .orderBy("id", "asc")
            .limit(STORY_MOMENTS_LIMIT),
      ),
  ),
  historyMoments: defineQuery(
    StoryArgs.pipe(WithPagination()),
    ({ args: { storyId, dir, limit, start }, ctx }) =>
      paginate(activeSources(ctx, storyId).where("momentKind", "IS NOT", null), {
        dir,
        limit,
        start,
        orderBy: STORY_MOMENT_ORDER,
      }),
  ),
  forConversation: defineQuery(
    Schema.Struct({ postId: Schema.String }),
    ({ args: { postId }, ctx }) =>
      builder.storySource
        .where("postId", "=", postId)
        .where("state", "=", "active")
        .whereExists("story", (story) => liveStory(readableNarrowedStory(ctx)(story)), {
          flip: false,
        })
        .where(passesStoryGate(ctx))
        .related("story")
        .orderBy("lastActivityAt", "desc")
        .orderBy("id", "desc")
        .limit(STORY_FOR_CONVERSATION_LIMIT),
  ),
  reactions: defineQuery(StoryArgs, ({ args: { storyId }, ctx }) =>
    builder.storyReaction
      .where("storyId", "=", storyId)
      .where(readableStoryRow(ctx))
      .related("member", (member) => member.related("user"))
      .orderBy("createdAt", "desc")
      .orderBy("id", "desc")
      .limit(STORY_REACTIONS_LIMIT),
  ),
  revisions: defineQuery(
    StoryArgs.pipe(WithPagination()),
    ({ args: { storyId, dir, limit, start }, ctx }) =>
      paginate(
        storyHistoryRevisions(builder.storyRevision.where("storyId", "=", storyId)).where(
          readableStoryRow(ctx),
        ),
        { dir, limit, start, orderBy: STORY_REVISION_ORDER },
      ),
  ),
  phaseChanges: defineQuery(StoryArgs, ({ args: { storyId }, ctx }) =>
    builder.storyPhaseChange
      .where("storyId", "=", storyId)
      .whereExists("story", readableNarrowedStory(ctx), { flip: false })
      .orderBy("at", "desc")
      .orderBy("id", "desc")
      .limit(STORY_PHASE_CHANGE_LIMIT),
  ),
  activity: defineQuery(
    Schema.Struct({ storyId: Schema.String, from: Schema.Number }),
    ({ args: { storyId, from }, ctx }) =>
      builder.storyActivityDay
        .where("storyId", "=", storyId)
        .where("day", ">=", from)
        .where(readableStoryRow(ctx))
        .orderBy("day", "asc")
        .orderBy("id", "asc"),
  ),
  settled: defineQuery(StoryArgs, ({ args: { storyId }, ctx }) =>
    builder.storyMemoryFact
      .where("storyId", "=", storyId)
      .where(readableStoryRow(ctx))
      .whereExists("memory", currentMemory, { flip: false })
      .related("memory", currentMemory)
      .orderBy("createdAt", "desc")
      .orderBy("id", "desc")
      .limit(STORY_SETTLED_LIMIT),
  ),
  guidance: defineQuery(StoryArgs, ({ args: { storyId }, ctx }) =>
    builder.storyGuidance
      .where("storyId", "=", storyId)
      .where("status", "=", "active")
      .where(readableStoryRow(ctx))
      .orderBy("createdAt", "asc")
      .orderBy("id", "asc"),
  ),
  myRuns: defineQuery(
    Schema.Struct({ storyId: Schema.String, since: Schema.Number }),
    ({ args: { storyId, since }, ctx }) =>
      builder.storyAgentRun
        .where("storyId", "=", storyId)
        .where("memberId", "=", ctx.memberId)
        .where("createdAt", ">=", since)
        .where(readableStoryRow(ctx))
        .orderBy("createdAt", "asc")
        .orderBy("id", "asc"),
  ),
  brief: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.memberStoryBrief
      .where("memberId", "=", ctx.memberId)
      .where("organizationId", "=", ctx.orgId)
      .orderBy("windowEndedAt", "desc")
      .one(),
  ),
  runMessages: defineQuery(
    Schema.Struct({
      messageIds: Schema.Array(Schema.String).pipe(Schema.maxItems(STORY_MESSAGE_RUN_MAX_MESSAGES)),
    }),
    ({ args: { messageIds }, ctx }) =>
      readableMessage(ctx)(builder.teamMessageBoardPostComment.where("id", "IN", [...messageIds]))
        .related("author", withActorIdentity)
        .related("reactions", commentReactions)
        .related("attachments", (file) =>
          file.where("status", "=", "Uploaded").orderBy("createdAt", "asc"),
        )
        .related("voiceMemos", voiceMemoPreviews)
        .orderBy("createdAt", "asc")
        .orderBy("id", "asc"),
  ),
};

export type StoryPageRow = QueryResultType<typeof storyQueries.page>[number];
export type StoryByIdResult = QueryResultType<typeof storyQueries.byId>;
export type StoryReferenceResult = QueryResultType<typeof storyQueries.reference>;
export type StoryWaitingPersonRow = QueryResultType<typeof storyQueries.waitingPeople>[number];
export type StorySourceRow = QueryResultType<typeof storyQueries.sources>[number];
export type StoryTimelineMomentsRow = QueryResultType<typeof storyQueries.timelineMoments>[number];
export type StoryTimelineMomentRow = StoryTimelineMomentsRow["sources"][number];
export type StoryHistoryMomentRow = QueryResultType<typeof storyQueries.historyMoments>[number];
export type StoryForConversationRow = QueryResultType<typeof storyQueries.forConversation>[number];
export type StoryReactionRow = QueryResultType<typeof storyQueries.reactions>[number];
export type StoryRevisionRow = QueryResultType<typeof storyQueries.revisions>[number];
export type StoryPhaseChangeRow = QueryResultType<typeof storyQueries.phaseChanges>[number];
export type StoryActivityDayRow = QueryResultType<typeof storyQueries.activity>[number];
export type StorySettledRow = QueryResultType<typeof storyQueries.settled>[number];
export type StoryGuidanceRow = QueryResultType<typeof storyQueries.guidance>[number];
export type StoryAgentRunRow = QueryResultType<typeof storyQueries.myRuns>[number];
export type StoryBriefResult = QueryResultType<typeof storyQueries.brief>;
export type StoryRunMessageRow = QueryResultType<typeof storyQueries.runMessages>[number];
