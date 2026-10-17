// i18n-ignore-file: story fixture data, not product copy
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { deterministicUlid } from "@reintersect/database/ulid";
import { appActivityAt } from "@reintersect/zero/helpers";
import { Array, Option, Order, pipe, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { appStreamActivityFixture, postCountsFixture } from "$lib/story/turnStateFixtures";
import {
  APP_LOG_STORY_EVENTS,
  APP_LOG_STORY_STREAMS,
  type AppLogStoryEvent,
  type AppLogStoryStream,
  type AppLogStoryStreamId,
} from "./appLogStoryEvents";

const FAILED = { ...ERRORED, retry: () => undefined, refetch: () => undefined };

export const APP_LOG_STORY_NOW = Date.UTC(2026, 9, 12, 15, 0);

export const APP_LOG_STORY_TEAM = { id: "team-product", slug: "product" } as const;

const MINUTE = 60_000;

const JOINED_AT = APP_LOG_STORY_NOW - 30 * 24 * 60 * MINUTE;

export const APP_LOG_STORY_SEEN_MINUTES_AGO = 150;

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

const heading = (text: string) => ({
  type: "heading",
  attrs: { level: 1 },
  content: [{ type: "text", text }],
});

const bulletList = (items: ReadonlyArray<string>) => ({
  type: "bulletList",
  content: items.map((text) => ({ type: "listItem", content: [paragraph(text)] })),
});

const documentOf = ({
  heading: title,
  paragraphs,
  bullets = [],
  code,
}: Pick<AppLogStoryEvent, "heading" | "paragraphs" | "bullets" | "code">) => ({
  type: "doc",
  content: [
    ...Option.toArray(Option.map(Option.fromNullable(title), heading)),
    ...paragraphs.map(paragraph),
    ...Option.toArray(
      Option.map(Option.liftPredicate(bullets, Array.isNonEmptyReadonlyArray), bulletList),
    ),
    ...Option.toArray(
      Option.map(Option.fromNullable(code), (text) => ({
        type: "codeBlock",
        attrs: { language: "bash" },
        content: [{ type: "text", text }],
      })),
    ),
  ],
});

export const appLogPostId = (thread: string) => `post-${thread}`;

export const APP_LOG_STORY_MOVED_POST = appLogPostId("REI-298");

export const APP_LOG_STORY_OPEN_POST = appLogPostId("deploy-482");

export const APP_LOG_STORY_RELEASE_POST = appLogPostId("release-2-4");

export const APP_LOG_STORY_BURST_POST = appLogPostId("push-main");

interface StreamRowOptions {
  readonly stream: AppLogStoryStream;
  readonly lastSeenAt: number | null;
  readonly subscribed?: boolean;
}

const streamRow = ({ stream, lastSeenAt, subscribed = true }: StreamRowOptions) => ({
  id: stream.id,
  teamId: APP_LOG_STORY_TEAM.id,
  name: stream.name,
  avatarKey: null,
  avatarUrl: null,
  avatarToolkitSlug: stream.toolkit,
  delivery: "digest",
  remember: false,
  revokedAt: null,
  createdByMemberId: "member-story",
  createdAt: JOINED_AT - MINUTE,
  updatedAt: JOINED_AT,
  ...appStreamActivityFixture({ id: stream.id, lastEventAt: APP_LOG_STORY_NOW, eventCount: 12 }),
  subscriptions:
    lastSeenAt === null ? undefined : { id: `subscription-${stream.id}`, subscribed, lastSeenAt },
});

const actorOf = (stream: AppLogStoryStream, persona: string | undefined) => ({
  id: `actor-${stream.id}`,
  kind: "app",
  displayName: persona ?? null,
  avatarUrl: null,
  member: undefined,
  appStream: streamRow({ stream, lastSeenAt: null }),
});

const reactionsOf = ({ reactions = [] }: AppLogStoryEvent) =>
  reactions.flatMap(({ emoji, by }) =>
    by.map((name) => {
      const id = name.toLowerCase();

      return {
        id: `reaction-${emoji}-${id}`,
        emoji,
        anchor: null,
        createdByTeamMember: {
          member: { id: `member-${id}`, user: { id: `user-${id}`, name, firstName: name } },
        },
      };
    }),
  );

const streamFor = (id: AppLogStoryStreamId) =>
  Option.getOrThrow(Array.findFirst(APP_LOG_STORY_STREAMS, (stream) => stream.id === id));

interface StoryRowsOptions {
  readonly movedPosts: ReadonlySet<string>;
  readonly liveEvents: ReadonlyArray<AppLogStoryEvent>;
}

const storyRows = ({ movedPosts, liveEvents }: StoryRowsOptions) => {
  const events = [...APP_LOG_STORY_EVENTS, ...liveEvents];
  const threadEvents = Array.groupBy(events, ({ thread }) => thread);

  return pipe(
    events,
    Array.map((event) => {
      const createdAt = APP_LOG_STORY_NOW - event.minutesAgo * MINUTE;
      const siblings = threadEvents[event.thread] ?? [event];
      const first = siblings[0] ?? event;
      const startedAt = APP_LOG_STORY_NOW - first.minutesAgo * MINUTE;
      const stream = streamFor(event.stream);
      const postId = appLogPostId(event.thread);
      const opens = first === event;
      const moved = movedPosts.has(postId);
      const movedAt = APP_LOG_STORY_NOW - 15 * MINUTE;
      const commentId = opens ? null : `comment-${event.thread}-${event.minutesAgo}`;

      return {
        id: deterministicUlid(createdAt, `${event.thread}-${event.minutesAgo}`),
        teamId: APP_LOG_STORY_TEAM.id,
        appStreamId: stream.id,
        postId,
        commentId,
        createdAt,
        appStream: streamRow({ stream, lastSeenAt: null }),
        post: {
          id: postId,
          teamId: APP_LOG_STORY_TEAM.id,
          title: { type: "doc", content: [paragraph(event.title)] },
          aiGeneratedTitle: event.title,
          content: documentOf(first),
          appThreadKey: event.thread,
          legacyAppEventCount: siblings.length,
          promotedAt: moved ? movedAt : null,
          promotedByMemberId: moved ? "member-story" : null,
          createdAt: startedAt,
          updatedAt: startedAt,
          lastAppActivityAt: createdAt,
          engagedAt: null,
          author: actorOf(stream, first.persona),
          reactions: reactionsOf(first),
          streamEntry: moved ? { id: `entry-${postId}`, teamId: APP_LOG_STORY_TEAM.id } : undefined,
        },
        comment:
          commentId === null
            ? undefined
            : {
                id: commentId,
                content: documentOf(event),
                createdAt,
                updatedAt: createdAt,
                author: actorOf(stream, event.persona),
                reactions: reactionsOf(event),
              },
      };
    }),
    Array.sort(Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id)),
  );
};

const PageArgs = Schema.Struct({
  appStreamId: Schema.optional(Schema.String),
  streamIds: Schema.optional(Schema.Array(Schema.String)),
  search: Schema.optional(Schema.String),
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  limit: Schema.optional(Schema.Number),
  inclusive: Schema.optional(Schema.Boolean),
  key: Schema.optional(Schema.String),
  postId: Schema.optional(Schema.String),
  after: Schema.optional(Schema.Number),
  start: Schema.optional(
    Schema.NullOr(Schema.Struct({ id: Schema.optional(Schema.NullOr(Schema.String)) })),
  ),
});

const decodeArgs = Schema.decodeUnknownOption(PageArgs);

const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

type StoryRow = ReturnType<typeof storyRows>[number];

const cardOf = ({ post }: StoryRow) =>
  post.promotedAt === null
    ? undefined
    : {
        id: post.id,
        teamId: APP_LOG_STORY_TEAM.id,
        titleText: post.aiGeneratedTitle,
        phase: "waiting" as const,
        circleStatus: undefined,
        statusChanges: [],
        members: [],
      };

const threadPost = (rows: ReadonlyArray<StoryRow>, postId: string | undefined) => {
  const thread = rows.filter((row) => row.postId === postId);

  return pipe(
    Array.head(thread),
    Option.map(({ post }) => ({
      ...post,
      ...postCountsFixture({
        id: post.id,
        commentCount: thread.length - 1,
        appEventCount: thread.length,
        lastAppEventAt: Math.max(...Array.map(thread, ({ createdAt }) => createdAt)),
        lastAppActivityAt: post.lastAppActivityAt,
      }),
    })),
    Option.getOrUndefined,
  );
};

const titleMatches = (row: StoryRow, search: string | undefined) => {
  if (search === undefined) return true;

  const needle = search.toLowerCase();

  return [row.post.aiGeneratedTitle, cardOf(row)?.titleText].some((title) =>
    title?.toLowerCase().includes(needle),
  );
};

const pageOf = (rows: ReadonlyArray<StoryRow>, args: unknown) => {
  const options = Option.getOrUndefined(decodeArgs(args));
  const chosen = options?.streamIds;
  const scoped = rows.filter(
    (row) =>
      (chosen === undefined || chosen.includes(row.appStreamId)) &&
      titleMatches(row, options?.search),
  );
  const ordered = options?.dir === "backward" ? Array.reverse(scoped) : scoped;
  const startId = options?.start?.id ?? null;
  const index = startId === null ? -1 : ordered.findIndex((row) => row.id === startId);
  const from = index === -1 ? 0 : index + (options?.inclusive ? 0 : 1);

  return ordered.slice(from, from + (options?.limit ?? ordered.length));
};

const unseenOf = (rows: ReadonlyArray<StoryRow>, args: unknown) => {
  const options = Option.getOrUndefined(decodeArgs(args));
  const after = options?.after ?? Number.POSITIVE_INFINITY;

  return pipe(
    rows,
    Array.filter(({ appStreamId }) => appStreamId === options?.appStreamId),
    Array.dedupeWith((first, second) => first.postId === second.postId),
    Array.filterMap(({ postId }) => Option.fromNullable(threadPost(rows, postId))),
    Array.filter((post) => (appActivityAt(post) ?? 0) > after),
  );
};

export type AppLogStoryState =
  | "loading"
  | "pagePending"
  | "error"
  | "logError"
  | "noStreams"
  | "quiet"
  | "populated"
  | "unseen";

interface AppLogViewOptions {
  readonly state: AppLogStoryState;
  readonly admin: boolean;
  readonly movedPosts: ReadonlySet<string>;
  readonly liveEvents?: ReadonlyArray<AppLogStoryEvent>;
  readonly unsubscribed?: ReadonlySet<string>;
}

export const appLogStoryView = ({
  state,
  admin,
  movedPosts,
  liveEvents = [],
  unsubscribed = new Set(),
}: AppLogViewOptions) => {
  const rows = state === "quiet" ? [] : storyRows({ movedPosts, liveEvents });
  const lastSeenAt =
    state === "unseen"
      ? APP_LOG_STORY_NOW - APP_LOG_STORY_SEEN_MINUTES_AGO * MINUTE
      : APP_LOG_STORY_NOW;
  const streams =
    state === "noStreams"
      ? []
      : APP_LOG_STORY_STREAMS.map((stream) =>
          streamRow({ stream, lastSeenAt, subscribed: !unsubscribed.has(stream.id) }),
        );

  const streamsView = (): StoryZeroView => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: FAILED };

    return view(streams);
  };

  const logView = (args: unknown): StoryZeroView => {
    if (state === "pagePending") return { current: [], details: UNKNOWN };
    if (state === "logError") return { current: [], details: FAILED };

    return view(pageOf(rows, args));
  };

  const views: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
    "circles.thisCircle": () =>
      view({
        id: APP_LOG_STORY_TEAM.id,
        slug: APP_LOG_STORY_TEAM.slug,
        name: "Product",
        emoji: "🌱",
        teamMembers: [],
        bookmarks: [],
      }),
    "circles.meMember": () =>
      view({
        id: "team-member-story",
        teamId: APP_LOG_STORY_TEAM.id,
        memberId: "member-story",
        role: admin ? "admin" : "member",
        createdAt: JOINED_AT,
        joinedAt: JOINED_AT,
      }),
    "appStreams.forCircle": streamsView,
    "appStreams.unseenConversations": (args) => view(unseenOf(rows, args)),
    "appStreams.conversationByPostId": (args) =>
      view(threadPost(rows, Option.getOrUndefined(decodeArgs(args))?.postId)),
    "circleChat.streamCard": (args) => {
      const postId = Option.getOrUndefined(decodeArgs(args))?.postId;
      const row = rows.find((candidate) => candidate.postId === postId);

      return view(row && cardOf(row));
    },
    "appStreams.logEntry": (args) => {
      const key = Option.getOrUndefined(decodeArgs(args))?.key;

      return view(rows.find((row) => row.id === key || row.commentId === key));
    },
    "appStreams.log": logView,
  };

  return (queryName: string | undefined, args: unknown): StoryZeroView =>
    views[queryName ?? ""]?.(args) ?? { current: undefined, details: COMPLETE };
};
