import type { PublicRecentActivityKind, RecentActivityEntry } from "@reintersect/effect/services";
import { Array, Match, Order } from "effect";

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
    Match.orElse(({ kind, postId }) => `${kind}:${postId}`),
  );

/** Folds consecutive items with the same key into the first (newest) one, counting the repeats. */
export const collapseRepeats = <A>(items: ReadonlyArray<A>, keyOf: (item: A) => string) =>
  Array.reduce(
    items,
    [] as ReadonlyArray<CollapsedRecentActivityItem<A>>,
    (collapsed, item): ReadonlyArray<CollapsedRecentActivityItem<A>> =>
      Array.matchRight(collapsed, {
        onEmpty: () => [{ item, count: 1 }],
        onNonEmpty: (init, last) =>
          keyOf(last.item) === keyOf(item)
            ? Array.append(init, { item: last.item, count: last.count + 1 })
            : Array.append(collapsed, { item, count: 1 }),
      }),
  );
