import type { TTL } from "@reintersect/database/zero";
import type { useZero } from "@reintersect/database/zero/react";
import type { ChatPageArgs } from "@/hooks/chat/types";
import type { PreloadHandle } from "@/lib/prefetch/types";
import {
  CIRCLE_CHAT_PANE_PAGE_SIZE,
  getCircleChatPaneEventsPageQuery,
  getCircleChatStreamPageQuery,
  queries,
} from "@reintersect/zero";
import { Match, Option } from "effect";
import { reintersectClosedSince } from "@/components/chat/extras/relativeDays";
import { loopStripSince } from "@/components/circleChat/machine/loopStripState";
import { newerArgs, olderArgs, seedArgs } from "@/hooks/chat/chatPages";

export const CIRCLE_CHAT_PRELOAD_TTL: TTL = "2m";
export const CIRCLE_CHAT_MOBILE_PAGE_SIZE = 50;

type Zero = ReturnType<typeof useZero>;

export type { PreloadHandle };

export interface CircleStreamCursor {
  readonly id: string;
}

interface StreamPageOptions {
  readonly teamId: string;
  readonly args: ChatPageArgs<CircleStreamCursor>;
}

export const circleStreamPage = ({ teamId, args }: StreamPageOptions) =>
  getCircleChatStreamPageQuery({
    teamId,
    dir: args.dir,
    limit: args.limit,
    start: args.start,
    inclusive: args.inclusive,
  });

export interface CircleChatReadTarget {
  readonly kind: "read";
  readonly teamId: string;
  readonly readEntryId: string | null;
  readonly landing: boolean;
}

export interface CircleChatMessageTarget {
  readonly kind: "message";
  readonly teamId: string;
  readonly messageId: string;
}

export type CircleChatOpenTarget = CircleChatReadTarget | CircleChatMessageTarget;

export interface ConversationPaneTarget {
  readonly teamId: string;
  readonly postId: string;
}

interface PreloadOptions<T> {
  readonly zero: Zero;
  readonly target: T;
}

const OPTIONS = { ttl: CIRCLE_CHAT_PRELOAD_TTL };

const preloadCircleChatExtras = (zero: Zero, teamId: string) => [
  zero.preload(queries.dmExtras.circlePromises({ teamId }), OPTIONS),
  zero.preload(
    queries.dmExtras.circlePromisesClosedByReintersect({
      teamId,
      sinceMs: reintersectClosedSince(Date.now()),
    }),
    OPTIONS,
  ),
  zero.preload(queries.dmExtras.myFollowUps({}), OPTIONS),
];

export const preloadCircleChatBatch = ({
  zero,
  target: { teamId, readEntryId, landing },
}: PreloadOptions<CircleChatReadTarget>) => {
  const opening = [
    zero.preload(queries.circleChat.membership({ teamId }), OPTIONS),
    zero.preload(queries.circleChat.agreedNudges({ teamId }), OPTIONS),
    ...preloadCircleChatExtras(zero, teamId),
    zero.preload(queries.circleChat.recentCards({ teamId }), OPTIONS),
    zero.preload(
      circleStreamPage({
        teamId,
        args: seedArgs<CircleStreamCursor>(CIRCLE_CHAT_MOBILE_PAGE_SIZE),
      }),
      OPTIONS,
    ),
  ];
  if (!landing || readEntryId === null) return opening;

  const cursor = { id: readEntryId };

  return [
    ...opening,
    ...Option.match(loopStripSince(readEntryId), {
      onNone: () => [],
      onSome: (since) => [zero.preload(queries.circleChat.catchUp({ teamId, since }), OPTIONS)],
    }),
    zero.preload(
      circleStreamPage({
        teamId,
        args: olderArgs({ cursor, limit: CIRCLE_CHAT_MOBILE_PAGE_SIZE, inclusive: true }),
      }),
      OPTIONS,
    ),
    zero.preload(
      circleStreamPage({
        teamId,
        args: newerArgs({ cursor, limit: CIRCLE_CHAT_MOBILE_PAGE_SIZE }),
      }),
      OPTIONS,
    ),
  ];
};

const preloadAroundMessage = ({
  zero,
  target: { teamId, messageId },
}: PreloadOptions<CircleChatMessageTarget>) => {
  const view = zero.materialize(
    queries.circleChat.streamEntry({ teamId, key: messageId }),
    OPTIONS,
  );
  const pages: Array<PreloadHandle> = [];
  const unsubscribe = view.addListener((entry) => {
    if (entry === undefined || pages.length > 0) return;

    const cursor = { id: entry.id };

    pages.push(
      zero.preload(
        circleStreamPage({
          teamId,
          args: olderArgs({ cursor, limit: CIRCLE_CHAT_MOBILE_PAGE_SIZE }),
        }),
        OPTIONS,
      ),
      zero.preload(
        circleStreamPage({
          teamId,
          args: newerArgs({ cursor, limit: CIRCLE_CHAT_MOBILE_PAGE_SIZE }),
        }),
        OPTIONS,
      ),
    );
  });

  return {
    cleanup: () => {
      unsubscribe();
      view.destroy();
      for (const { cleanup } of pages) cleanup();
    },
  };
};

export const preloadCircleChatOpen = ({ zero, target }: PreloadOptions<CircleChatOpenTarget>) => {
  const { teamId } = target;

  return Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      read: (read) => preloadCircleChatBatch({ zero, target: read }),
      message: (message) => [
        zero.preload(queries.circleChat.membership({ teamId }), OPTIONS),
        zero.preload(queries.circleChat.agreedNudges({ teamId }), OPTIONS),
        ...preloadCircleChatExtras(zero, teamId),
        zero.preload(queries.circleChat.recentCards({ teamId }), OPTIONS),
        preloadAroundMessage({ zero, target: message }),
      ],
    }),
  );
};

export const preloadConversationPaneOpen = ({
  zero,
  target: { teamId, postId },
}: PreloadOptions<ConversationPaneTarget>) => [
  zero.preload(queries.posts.reference({ postId }), OPTIONS),
  zero.preload(queries.posts.thisPost({ postId }), OPTIONS),
  zero.preload(queries.circleChat.card({ teamId, postId }), OPTIONS),
  zero.preload(
    getCircleChatPaneEventsPageQuery({
      teamId,
      postId,
      dir: "backward",
      limit: CIRCLE_CHAT_PANE_PAGE_SIZE,
      start: null,
    }),
    OPTIONS,
  ),
  zero.preload(
    getCircleChatPaneEventsPageQuery({ teamId, postId, dir: "forward", limit: 1, start: null }),
    OPTIONS,
  ),
  zero.preload(queries.ai.conversationsForPost({ postId, teamId }), OPTIONS),
  zero.preload(queries.calls.forPost({ postId, teamId }), OPTIONS),
  zero.preload(queries.calls.mirrorsForPost({ postId, teamId }), OPTIONS),
];
