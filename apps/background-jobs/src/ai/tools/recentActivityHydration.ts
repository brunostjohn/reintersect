import type { ReactionTarget } from "@reintersect/effect/services";
import type {
  CollapsedRecentActivityItem,
  RecentActivityItem,
  SearchedItem,
} from "./recentActivityCollapse";
import type { CommentSummary } from "./recentActivityComments";
import type {
  CircleSummary,
  MemberSummary,
  MessageSummary,
  PostSummary,
  RecentActivityOutputEntry,
} from "./recentActivityOutput";
import { circleViewPath, getCirclePermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";
import { loadCommentSummaries } from "./recentActivityComments";
import { loadCustomEmojiNames, reactionEmojiLabel } from "./recentActivityEmoji";
import {
  circleIdOf,
  commentIdOf,
  memberIdOf,
  messageIdOf,
  postIdOf,
  uniqueIds,
} from "./recentActivityIds";
import {
  loadCircleSummaries,
  loadMemberSummaries,
  loadMessageSummaries,
  loadPostSummaries,
} from "./recentActivityLoaders";
import { formatRelativeTime } from "./relativeTime";

interface Summaries {
  readonly posts: HashMap.HashMap<string, PostSummary>;
  readonly comments: HashMap.HashMap<string, CommentSummary>;
  readonly messages: HashMap.HashMap<string, MessageSummary>;
  readonly members: HashMap.HashMap<string, MemberSummary>;
  readonly circles: HashMap.HashMap<string, CircleSummary>;
  readonly emojiNames: ReadonlyMap<string, string>;
}

const searchSelection = (item: SearchedItem, summaries: Summaries) =>
  pipe(
    Option.fromNullable(item.selectedPostId),
    Option.flatMap((postId) => HashMap.get(summaries.posts, postId)),
    Option.map(({ title, url }) => ({ type: "post" as const, title, url })),
    Option.orElse(() =>
      Option.fromNullable(item.selectedCircleId).pipe(
        Option.flatMap((circleId) => HashMap.get(summaries.circles, circleId)),
        Option.map(({ name, slug }) => ({
          type: "circle" as const,
          name,
          url: getCirclePermalink({ origin: appUrl, teamSlug: slug }),
        })),
      ),
    ),
    Option.orElse(() =>
      Option.fromNullable(item.selectedMemberId).pipe(
        Option.flatMap((memberId) => HashMap.get(summaries.members, memberId)),
        Option.map(({ name, url }) => ({ type: "member" as const, name, url })),
      ),
    ),
    Option.getOrNull,
  );

const reactionTarget = (target: ReactionTarget, summaries: Summaries) =>
  Match.value(target).pipe(
    Match.when({ type: "post" }, ({ id }) =>
      Option.map(HashMap.get(summaries.posts, id), (post) => ({ type: "post" as const, post })),
    ),
    Match.when({ type: "reply" }, ({ id }) =>
      Option.map(HashMap.get(summaries.comments, id), ({ reply, chatMessage }) =>
        Option.match(reply, {
          onSome: (filed) => ({ type: "reply" as const, reply: filed }),
          onNone: () => ({ type: "chatMessage" as const, message: chatMessage }),
        }),
      ),
    ),
    Match.when({ type: "dm" }, ({ id }) =>
      Option.map(HashMap.get(summaries.messages, id), (message) => ({
        type: "dm" as const,
        message,
      })),
    ),
    Match.exhaustive,
  );

interface ResolveEntryOptions {
  readonly collapsed: CollapsedRecentActivityItem<RecentActivityItem>;
  readonly now: number;
  readonly summaries: Summaries;
}

const resolveEntry = ({
  collapsed: { item, count },
  now,
  summaries,
}: ResolveEntryOptions): Option.Option<RecentActivityOutputEntry> => {
  const timing = { at: new Date(item.at), ago: formatRelativeTime(item.at, now), count };

  return Match.value(item).pipe(
    Match.whenOr(
      { kind: "postCreated" },
      { kind: "postEdited" },
      { kind: "postViewed" },
      ({ kind, postId }) =>
        Option.map(HashMap.get(summaries.posts, postId), (post) => ({ kind, ...timing, post })),
    ),
    Match.whenOr({ kind: "replyCreated" }, { kind: "replyEdited" }, ({ kind, replyId }) =>
      HashMap.get(summaries.comments, replyId).pipe(
        Option.flatMap(({ reply }) => reply),
        Option.map((reply) => ({ kind, ...timing, reply })),
      ),
    ),
    Match.whenOr(
      { kind: "chatMessageSent" },
      { kind: "chatMessageEdited" },
      ({ kind, messageId }) =>
        Option.map(HashMap.get(summaries.comments, messageId), ({ chatMessage }) => ({
          kind,
          ...timing,
          message: chatMessage,
        })),
    ),
    Match.when({ kind: "circleViewed" }, ({ kind, teamId, view }) =>
      Option.map(HashMap.get(summaries.circles, teamId), (circle) => ({
        kind,
        ...timing,
        circle,
        view,
        url: new URL(circleViewPath({ teamSlug: circle.slug, view }), appUrl).toString(),
      })),
    ),
    Match.when({ kind: "reactionGiven" }, ({ kind, emoji, target }) =>
      Option.map(reactionTarget(target, summaries), (resolved) => ({
        kind,
        ...timing,
        emoji: reactionEmojiLabel(emoji, summaries.emojiNames),
        target: resolved,
      })),
    ),
    Match.when({ kind: "dmSent" }, ({ kind, messageId }) =>
      Option.map(HashMap.get(summaries.messages, messageId), (message) => ({
        kind,
        ...timing,
        message,
      })),
    ),
    Match.when({ kind: "dmViewed" }, ({ kind, memberId }) =>
      Option.map(HashMap.get(summaries.members, memberId), (member) => ({
        kind,
        ...timing,
        memberId,
        counterpartName: member.name,
        url: member.url,
      })),
    ),
    Match.when({ kind: "searched" }, (searched) =>
      Option.some({
        kind: searched.kind,
        ...timing,
        query: searched.query,
        selected: searchSelection(searched, summaries),
      }),
    ),
    Match.exhaustive,
  );
};

interface HydrateRecentActivityOptions {
  readonly items: ReadonlyArray<CollapsedRecentActivityItem<RecentActivityItem>>;
  readonly now: number;
}

export const hydrateRecentActivity = Effect.fn("ai.GetRecentActivity.hydrate")(function* ({
  items,
  now,
}: HydrateRecentActivityOptions) {
  const currentUser = yield* CurrentUser;

  const raw = Array.map(items, ({ item }) => item);
  const [posts, comments, messages, members, circles, emojiNames] = yield* Effect.all(
    [
      loadPostSummaries(currentUser, uniqueIds(raw, postIdOf)),
      loadCommentSummaries(currentUser, uniqueIds(raw, commentIdOf)),
      loadMessageSummaries(currentUser, uniqueIds(raw, messageIdOf)),
      loadMemberSummaries(currentUser, uniqueIds(raw, memberIdOf)),
      loadCircleSummaries(currentUser, uniqueIds(raw, circleIdOf)),
      loadCustomEmojiNames({ orgId: currentUser.orgId, items: raw }),
    ],
    { concurrency: 6 },
  );
  const summaries = { posts, comments, messages, members, circles, emojiNames };

  return Array.filterMap(items, (collapsed) => resolveEntry({ collapsed, now, summaries }));
});
