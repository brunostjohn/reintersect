import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { GetStories } from "#ai/tools/getStories";
import { type Prisma, PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, pipe, Schema } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import {
  conversationStoriesWhere,
  readableStoriesWhere,
  STORY_AUDIENCE_SELECT,
  sharedChatReaders,
  storiesEveryReaderCanRead,
} from "#ai/tools/stories/access";
import { storyPermalink } from "#ai/tools/stories/links";
import { loadMemberNames } from "#stories/write/labels";
import { loadWaitingPersonNames, storyWaitingOn } from "#stories/write/waitingPeople";

export const GET_STORIES_PAGE_SIZE = 20;

export class InvalidGetStoriesCursorError extends Schema.TaggedError<InvalidGetStoriesCursorError>()(
  "InvalidGetStoriesCursorError",
  {
    cursor: Schema.String,
    message: Schema.String,
  },
) {}

const STORY_ROW_SELECT = {
  ...STORY_AUDIENCE_SELECT,
  emoji: true,
  title: true,
  phase: true,
  waitingOnMemberIds: true,
  waitingOnPersonIds: true,
  waitingOnProbablePersonIds: true,
  waitingOnLabel: true,
  whereStands: true,
  lastActivityAt: true,
} satisfies Prisma.StorySelect;

const STORY_ORDER = [
  { phaseRank: "desc" },
  { lastActivityAt: "desc" },
  { id: "desc" },
] satisfies ReadonlyArray<Prisma.StoryOrderByWithRelationInput>;

const textMatch = (query: string) =>
  ({
    OR: [
      { title: { contains: query, mode: "insensitive" } },
      { whereStands: { contains: query, mode: "insensitive" } },
    ],
  }) satisfies Prisma.StoryWhereInput;

export const GetStoriesLive = Effect.fn("ai.GetStoriesLive")(function* ({
  query,
  phase,
  conversationId,
  cursor,
  limit,
}: Tool.Parameters<typeof GetStories>): EffectToolFn<typeof GetStories> {
  const db = yield* PrismaService;
  const currentUser = yield* CurrentUser;

  const readable = yield* withSafeToolFailure(readableStoriesWhere);
  const chatReaders = yield* sharedChatReaders;
  const belongsTo = yield* Effect.transposeMapOption(
    Option.fromNullable(conversationId),
    conversationStoriesWhere,
  ).pipe(withSafeToolFailure);
  const pageSize = limit ?? GET_STORIES_PAGE_SIZE;
  const filters = [
    readable,
    ...Option.toArray(belongsTo),
    ...Option.toArray(Option.map(Option.fromNullable(phase), (value) => ({ phase: value }))),
    ...Option.toArray(Option.map(Option.fromNullable(query), textMatch)),
  ] satisfies ReadonlyArray<Prisma.StoryWhereInput>;

  const after = yield* Effect.transposeMapOption(Option.fromNullable(cursor), (id) =>
    withSafeToolFailure(
      db.story.findFirst({
        where: { AND: [...filters, { id }] },
        select: { id: true, phaseRank: true, lastActivityAt: true },
      }),
    ).pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () =>
          new InvalidGetStoriesCursorError({
            cursor: id,
            message:
              "The story cursor is invalid for these filters. Use nextCursor from the previous page with the same filters.",
          }),
      ),
    ),
  );
  const afterCursor = Option.match(after, {
    onNone: () => [],
    onSome: ({ id, phaseRank, lastActivityAt }) => [
      {
        OR: [
          { phaseRank: { lt: phaseRank } },
          { phaseRank, lastActivityAt: { lt: lastActivityAt } },
          { phaseRank, lastActivityAt, id: { lt: id } },
        ],
      },
    ],
  });

  const rows = yield* withSafeToolFailure(
    db.story.findMany({
      where: { AND: [...filters, ...afterCursor] },
      select: STORY_ROW_SELECT,
      orderBy: STORY_ORDER,
      take: pageSize + 1,
    }),
  );
  const page = Array.take(rows, pageSize);
  const hasMore = rows.length > pageSize;
  const everyReaderIds = yield* Effect.transposeMapOption(chatReaders, (readers) =>
    storiesEveryReaderCanRead({ organizationId: currentUser.orgId, readers, rows: page }),
  ).pipe(withSafeToolFailure);
  const shown = Option.match(everyReaderIds, {
    onNone: () => page,
    onSome: (allowed) => Array.filter(page, ({ id }) => HashSet.has(allowed, id)),
  });

  const waiting = Array.filter(shown, (story) => story.phase === "waiting");
  const memberNames = yield* withSafeToolFailure(
    loadMemberNames({
      organizationId: currentUser.orgId,
      memberIds: Array.flatMap(waiting, ({ waitingOnMemberIds }) => waitingOnMemberIds),
    }),
  );
  const personNames = yield* withSafeToolFailure(
    loadWaitingPersonNames({
      organizationId: currentUser.orgId,
      personIds: Array.flatMap(waiting, ({ waitingOnPersonIds }) => waitingOnPersonIds),
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.list.count": shown.length,
    "stories.list.withheld_count": page.length - shown.length,
    "stories.list.has_more": hasMore,
    "stories.list.by_conversation": Option.isSome(belongsTo),
    "stories.list.shared_chat": Option.isSome(chatReaders),
  });

  return {
    stories: Array.map(shown, (story) => ({
      storyId: story.id,
      emoji: story.emoji,
      title: story.title,
      phase: story.phase,
      waitingOn:
        story.phase === "waiting"
          ? storyWaitingOn({
              memberIds: story.waitingOnMemberIds,
              people: {
                personIds: story.waitingOnPersonIds,
                probablePersonIds: story.waitingOnProbablePersonIds,
              },
              label: story.waitingOnLabel,
              memberNames,
              personNames,
            })
          : [],
      whereStands: story.whereStands,
      lastActivityAt: story.lastActivityAt,
      url: storyPermalink(story.id),
    })),
    hasMore,
    nextCursor: pipe(
      Array.last(page),
      Option.filter(() => hasMore),
      Option.map(({ id }) => id),
      Option.getOrUndefined,
    ),
  };
});
