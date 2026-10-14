import type { PublicRecentActivityKind, RecentActivityEntry } from "@reintersect/effect/services";
import { Array, Duration, Match, Order } from "effect";

export const CHAT_SEND_COLLAPSE_WINDOW = Duration.minutes(10);

export interface SearchedItem {
  readonly kind: "searched";
  readonly at: number;
  readonly query: string;
  readonly selectedPostId: string | null;
  readonly selectedCircleId: string | null;
  readonly selectedMemberId: string | null;
}

export type PublicRecentActivityEntry = Extract<
  RecentActivityEntry,
  { readonly kind: PublicRecentActivityKind }
>;

export type RecentActivityItem = PublicRecentActivityEntry | SearchedItem;

export interface CollapsedRecentActivityItem<A> {
  readonly item: A;
  readonly count: number;
}

export const byRecordedAtDesc = Order.reverse(
  Order.mapInput(Order.number, (item: RecentActivityItem) => item.at),
);

export const recentActivityCollapseKey = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.when(
      { kind: "reactionGiven" },
      ({ kind, target, emoji }) => `${kind}:${target.type}:${target.id}:${emoji}`,
    ),
    Match.when({ kind: "dmSent" }, ({ kind, messageId }) => `${kind}:${messageId}`),
    Match.when({ kind: "dmViewed" }, ({ kind, memberId }) => `${kind}:${memberId}`),
    Match.when({ kind: "searched" }, ({ kind, query }) => `${kind}:${query.trim().toLowerCase()}`),
    Match.whenOr(
      { kind: "replyCreated" },
      { kind: "replyEdited" },
      ({ kind, replyId }) => `${kind}:${replyId}`,
    ),
    Match.when({ kind: "chatMessageSent" }, ({ kind, teamId }) => `${kind}:${teamId}`),
    Match.when({ kind: "chatMessageEdited" }, ({ kind, messageId }) => `${kind}:${messageId}`),
    Match.when({ kind: "circleViewed" }, ({ kind, teamId, view }) => `${kind}:${teamId}:${view}`),
    Match.orElse(({ kind, postId }) => `${kind}:${postId}`),
  );

const withinSendWindow = (newer: RecentActivityItem, older: RecentActivityItem) =>
  newer.kind !== "chatMessageSent" ||
  newer.at - older.at <= Duration.toMillis(CHAT_SEND_COLLAPSE_WINDOW);

export const isRecentActivityRepeat = (head: RecentActivityItem, item: RecentActivityItem) =>
  recentActivityCollapseKey(head) === recentActivityCollapseKey(item) &&
  withinSendWindow(head, item);

/** Folds consecutive repeats into the first (newest) one, counting the repeats. */
export const collapseRepeats = <A>(
  items: ReadonlyArray<A>,
  isRepeat: (head: A, item: A) => boolean,
) =>
  Array.reduce(
    items,
    [] as ReadonlyArray<CollapsedRecentActivityItem<A>>,
    (collapsed, item): ReadonlyArray<CollapsedRecentActivityItem<A>> =>
      Array.matchRight(collapsed, {
        onEmpty: () => [{ item, count: 1 }],
        onNonEmpty: (init, last) =>
          isRepeat(last.item, item)
            ? Array.append(init, { item: last.item, count: last.count + 1 })
            : Array.append(collapsed, { item, count: 1 }),
      }),
  );
