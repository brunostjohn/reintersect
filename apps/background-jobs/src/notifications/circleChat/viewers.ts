import type { Duration } from "effect";
import { PrismaService } from "@reintersect/database";
import {
  circleChatViewingRedisKey,
  memberFocusedRedisKey,
  REALTIME_ACTIVITY_FOCUS_TTL,
  REALTIME_ACTIVITY_VIEWING_TTL,
  viewingRedisKey,
} from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { readLivePresenceInstances } from "#lib/notifications/redis";

export interface ChatViewScope {
  readonly streamTeamId: Option.Option<string>;
  readonly panePostId: Option.Option<string>;
}

const NO_VIEWERS = HashSet.empty<string>();

const memberIdOf = (instance: string) => Option.fromNullable(instance.split(":", 1)[0]);

const liveInstances = (key: string, ttl: Duration.Duration) =>
  readLivePresenceInstances(key, ttl).pipe(
    Effect.catchTag("RedisError", (cause) =>
      Effect.logWarning("Failed to check chat viewing presence; alerting as usual", {
        cause,
      }).pipe(Effect.as(Array.empty<string>())),
    ),
  );

export const chatStreamViewerIds = Effect.fn("circleChat.notifications.streamViewers")(function* (
  teamId: string,
) {
  const instances = yield* liveInstances(
    circleChatViewingRedisKey(teamId),
    REALTIME_ACTIVITY_VIEWING_TTL,
  );

  return HashSet.fromIterable(Array.filterMap(instances, memberIdOf));
});

export const conversationPaneViewerIds = Effect.fn("circleChat.notifications.paneViewers")(
  function* (postId: string) {
    const viewing = yield* liveInstances(viewingRedisKey(postId), REALTIME_ACTIVITY_VIEWING_TTL);
    const focused = yield* Effect.forEach(
      Array.dedupe(Array.filterMap(viewing, memberIdOf)),
      (memberId) => liveInstances(memberFocusedRedisKey(memberId), REALTIME_ACTIVITY_FOCUS_TTL),
      { concurrency: 10 },
    );
    const focusedInstances = HashSet.fromIterable(Array.flatten(focused));

    return HashSet.fromIterable(
      pipe(
        viewing,
        Array.filter((instance) => HashSet.has(focusedInstances, instance)),
        Array.filterMap(memberIdOf),
      ),
    );
  },
);

export const chatMessageViewScope = Effect.fn("circleChat.notifications.messageViewScope")(
  function* (messageId: string) {
    const db = yield* PrismaService;

    const message = yield* db.teamMessageBoardPostComment
      .findUnique({
        where: { id: messageId },
        select: {
          postId: true,
          streamEntry: { select: { teamId: true } },
          team: { select: { kind: true } },
          post: { select: { team: { select: { kind: true } } } },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    return pipe(
      message,
      Option.filter(({ post, team }) => (post?.team.kind ?? team?.kind) === "chat"),
      Option.match({
        onNone: (): ChatViewScope => ({ streamTeamId: Option.none(), panePostId: Option.none() }),
        onSome: ({ postId, streamEntry }): ChatViewScope => ({
          streamTeamId: Option.fromNullable(streamEntry?.teamId),
          panePostId: Option.fromNullable(postId),
        }),
      }),
    );
  },
);

export const chatViewerIds = Effect.fn("circleChat.notifications.viewers")(function* ({
  streamTeamId,
  panePostId,
}: ChatViewScope) {
  const stream = yield* Option.match(streamTeamId, {
    onNone: () => Effect.succeed(NO_VIEWERS),
    onSome: chatStreamViewerIds,
  });
  const pane = yield* Option.match(panePostId, {
    onNone: () => Effect.succeed(NO_VIEWERS),
    onSome: conversationPaneViewerIds,
  });

  return { stream, pane, any: HashSet.union(stream, pane) };
});

interface WithoutChatViewersOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly scope: ChatViewScope;
}

export const withoutChatViewers = Effect.fn("circleChat.notifications.withoutViewers")(function* ({
  memberIds,
  scope,
}: WithoutChatViewersOptions) {
  if (Array.isEmptyReadonlyArray(memberIds)) return [];

  const viewers = yield* chatViewerIds(scope);

  return Array.filter(memberIds, (memberId) => !HashSet.has(viewers.any, memberId));
});

interface WithoutMessageViewersOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly messageId: string;
}

export const withoutChatMessageViewers = Effect.fn(
  "circleChat.notifications.withoutMessageViewers",
)(function* ({ memberIds, messageId }: WithoutMessageViewersOptions) {
  if (Array.isEmptyReadonlyArray(memberIds)) return [];

  return yield* withoutChatViewers({ memberIds, scope: yield* chatMessageViewScope(messageId) });
});
