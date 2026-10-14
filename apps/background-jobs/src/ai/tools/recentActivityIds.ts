import type { RecentActivityItem } from "./recentActivityCollapse";
import { Array, Match, Option } from "effect";

export const uniqueIds = (
  items: ReadonlyArray<RecentActivityItem>,
  pick: (item: RecentActivityItem) => Option.Option<string>,
) => Array.dedupe(Array.filterMap(items, pick));

export const postIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.whenOr(
      { kind: "postCreated" },
      { kind: "postEdited" },
      { kind: "postViewed" },
      ({ postId }) => Option.some(postId),
    ),
    Match.when({ kind: "reactionGiven", target: { type: "post" } }, ({ target }) =>
      Option.some(target.id),
    ),
    Match.when({ kind: "searched" }, ({ selectedPostId }) => Option.fromNullable(selectedPostId)),
    Match.orElse(() => Option.none<string>()),
  );

export const commentIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.whenOr({ kind: "replyCreated" }, { kind: "replyEdited" }, ({ replyId }) =>
      Option.some(replyId),
    ),
    Match.whenOr({ kind: "chatMessageSent" }, { kind: "chatMessageEdited" }, ({ messageId }) =>
      Option.some(messageId),
    ),
    Match.when({ kind: "reactionGiven", target: { type: "reply" } }, ({ target }) =>
      Option.some(target.id),
    ),
    Match.orElse(() => Option.none<string>()),
  );

export const messageIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.when({ kind: "dmSent" }, ({ messageId }) => Option.some(messageId)),
    Match.when({ kind: "reactionGiven", target: { type: "dm" } }, ({ target }) =>
      Option.some(target.id),
    ),
    Match.orElse(() => Option.none<string>()),
  );

export const memberIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.when({ kind: "dmViewed" }, ({ memberId }) => Option.some(memberId)),
    Match.when({ kind: "searched" }, ({ selectedMemberId }) =>
      Option.fromNullable(selectedMemberId),
    ),
    Match.orElse(() => Option.none<string>()),
  );

export const circleIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.when({ kind: "circleViewed" }, ({ teamId }) => Option.some(teamId)),
    Match.when({ kind: "searched" }, ({ selectedCircleId }) =>
      Option.fromNullable(selectedCircleId),
    ),
    Match.orElse(() => Option.none<string>()),
  );
