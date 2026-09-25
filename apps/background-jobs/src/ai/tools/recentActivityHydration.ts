import type { JSONContent } from "@tiptap/core";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import type {
  CollapsedRecentActivityItem,
  RecentActivityItem,
  SearchedItem,
} from "./recentActivityCollapse";
import type {
  MemberSummary,
  MessageSummary,
  PostSummary,
  RecentActivityOutputEntry,
  ReplySummary,
  SelectedCircleSummary,
} from "./recentActivityOutput";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import {
  getCirclePermalink,
  getConversationPermalink,
  getMessagePermalink,
  getPersonPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { formatActorName, formatDisplayName } from "./lib";
import { loadCustomEmojiNames, reactionEmojiLabel } from "./recentActivityEmoji";
import { formatRelativeTime } from "./relativeTime";

const SNIPPET_LENGTH = 200;

const userNameSelect = { select: { firstName: true, lastName: true, name: true } } as const;
const circleSelect = { select: { id: true, name: true, slug: true, emoji: true } } as const;

const snippetOf = (text: string) =>
  text.length > SNIPPET_LENGTH ? `${text.slice(0, SNIPPET_LENGTH).trimEnd()}…` : text;

const uniqueIds = (
  items: ReadonlyArray<RecentActivityItem>,
  pick: (item: RecentActivityItem) => Option.Option<string>,
) => Array.dedupe(Array.filterMap(items, pick));

const postIdOf = (item: RecentActivityItem) =>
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

const replyIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.whenOr({ kind: "replyCreated" }, { kind: "replyEdited" }, ({ replyId }) =>
      Option.some(replyId),
    ),
    Match.when({ kind: "reactionGiven", target: { type: "reply" } }, ({ target }) =>
      Option.some(target.id),
    ),
    Match.orElse(() => Option.none<string>()),
  );

const messageIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.when({ kind: "dmSent" }, ({ messageId }) => Option.some(messageId)),
    Match.when({ kind: "reactionGiven", target: { type: "dm" } }, ({ target }) =>
      Option.some(target.id),
    ),
    Match.orElse(() => Option.none<string>()),
  );

const memberIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.when({ kind: "dmViewed" }, ({ memberId }) => Option.some(memberId)),
    Match.when({ kind: "searched" }, ({ selectedMemberId }) =>
      Option.fromNullable(selectedMemberId),
    ),
    Match.orElse(() => Option.none<string>()),
  );

const circleIdOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.when({ kind: "searched" }, ({ selectedCircleId }) =>
      Option.fromNullable(selectedCircleId),
    ),
    Match.orElse(() => Option.none<string>()),
  );

const whenAny = <A, E, R>(
  ids: ReadonlyArray<string>,
  query: (ids: Array<string>) => Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.if(Array.isNonEmptyReadonlyArray(ids), {
    onTrue: () => query([...ids]),
    onFalse: () => Effect.succeed<ReadonlyArray<A>>([]),
  });

const loadPostSummaries = Effect.fn("ai.GetRecentActivity.loadPosts")(function* (
  currentUser: ReintersectSearchSubject,
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* whenAny(postIds, (ids) =>
    db.teamMessageBoardPost.findMany({
      where: { id: { in: ids }, team: activeCircleWhere(currentUser) },
      select: {
        id: true,
        title: true,
        content: true,
        author: { select: ACTOR_IDENTITY_SELECT },
        team: circleSelect,
      },
    }),
  );

  return yield* Effect.forEach(posts, (post) =>
    Effect.all([
      convertToPlainText("title", post.title as JSONContent),
      convertToPlainText("posts", post.content as JSONContent, { assetMarkers: true }),
    ]).pipe(
      Effect.map(([title, text]): [string, PostSummary] => [
        post.id,
        {
          postId: post.id,
          title,
          snippet: snippetOf(text),
          authorName: formatActorName(post.author),
          url: getConversationPermalink({
            origin: appUrl,
            postId: post.id,
            teamSlug: post.team.slug,
          }),
          circle: post.team,
        },
      ]),
    ),
  ).pipe(Effect.map(HashMap.fromIterable));
});

const loadReplySummaries = Effect.fn("ai.GetRecentActivity.loadReplies")(function* (
  currentUser: ReintersectSearchSubject,
  replyIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const replies = yield* whenAny(replyIds, (ids) =>
    db.teamMessageBoardPostComment.findMany({
      where: { id: { in: ids }, post: { team: activeCircleWhere(currentUser) } },
      select: {
        id: true,
        repliesToId: true,
        postId: true,
        content: true,
        author: { select: ACTOR_IDENTITY_SELECT },
        post: { select: { id: true, title: true, team: circleSelect } },
      },
    }),
  );

  return yield* Effect.forEach(replies, (reply) =>
    Effect.all([
      convertToPlainText("title", reply.post.title as JSONContent),
      convertToPlainText("comments", reply.content as JSONContent, { assetMarkers: true }),
    ]).pipe(
      Effect.map(([title, text]): [string, ReplySummary] => {
        const teamSlug = reply.post.team.slug;

        return [
          reply.id,
          {
            replyId: reply.id,
            parentReplyId: reply.repliesToId,
            snippet: snippetOf(text),
            authorName: formatActorName(reply.author),
            url: getReplyPermalink({
              origin: appUrl,
              parentReplyId: reply.repliesToId,
              postId: reply.postId,
              replyId: reply.id,
              teamSlug,
            }),
            post: {
              postId: reply.postId,
              title,
              url: getConversationPermalink({ origin: appUrl, postId: reply.postId, teamSlug }),
              circle: reply.post.team,
            },
          },
        ];
      }),
    ),
  ).pipe(Effect.map(HashMap.fromIterable));
});

const loadMessageSummaries = Effect.fn("ai.GetRecentActivity.loadMessages")(function* (
  currentUser: ReintersectSearchSubject,
  messageIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const messages = yield* whenAny(messageIds, (ids) =>
    db.memberChatMessage.findMany({
      where: {
        id: { in: ids },
        OR: [{ fromMemberId: currentUser.memberId }, { toMemberId: currentUser.memberId }],
      },
      select: {
        id: true,
        content: true,
        fromMemberId: true,
        toMemberId: true,
        fromMember: { select: { user: userNameSelect } },
        toMember: { select: { user: userNameSelect } },
      },
    }),
  );

  return yield* Effect.forEach(messages, (message) =>
    convertToPlainText("messages", message.content as JSONContent, { assetMarkers: true }).pipe(
      Effect.map((text): [string, MessageSummary] => {
        const sentByMe = message.fromMemberId === currentUser.memberId;
        const counterpart = sentByMe ? message.toMember : message.fromMember;
        const counterpartId = sentByMe ? message.toMemberId : message.fromMemberId;

        return [
          message.id,
          {
            messageId: message.id,
            counterpartName: formatDisplayName(counterpart.user),
            snippet: snippetOf(text),
            url: getMessagePermalink({
              origin: appUrl,
              personId: counterpartId,
              messageId: message.id,
            }),
          },
        ];
      }),
    ),
  ).pipe(Effect.map(HashMap.fromIterable));
});

const loadMemberSummaries = Effect.fn("ai.GetRecentActivity.loadMembers")(function* (
  currentUser: ReintersectSearchSubject,
  memberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const members = yield* whenAny(memberIds, (ids) =>
    db.member.findMany({
      where: { id: { in: ids }, organizationId: currentUser.orgId, deactivated: false },
      select: { id: true, user: userNameSelect },
    }),
  );

  return HashMap.fromIterable(
    Array.map(members, (member): [string, MemberSummary] => [
      member.id,
      {
        name: formatDisplayName(member.user),
        url: getPersonPermalink({ origin: appUrl, personId: member.id }),
      },
    ]),
  );
});

const loadCircleSummaries = Effect.fn("ai.GetRecentActivity.loadCircles")(function* (
  currentUser: ReintersectSearchSubject,
  circleIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const circles = yield* whenAny(circleIds, (ids) =>
    db.team.findMany({
      where: { id: { in: ids }, ...activeCircleWhere(currentUser) },
      select: { id: true, name: true, slug: true },
    }),
  );

  return HashMap.fromIterable(
    Array.map(circles, (circle): [string, SelectedCircleSummary] => [
      circle.id,
      { name: circle.name, url: getCirclePermalink({ origin: appUrl, teamSlug: circle.slug }) },
    ]),
  );
});

interface Summaries {
  readonly posts: HashMap.HashMap<string, PostSummary>;
  readonly replies: HashMap.HashMap<string, ReplySummary>;
  readonly messages: HashMap.HashMap<string, MessageSummary>;
  readonly members: HashMap.HashMap<string, MemberSummary>;
  readonly circles: HashMap.HashMap<string, SelectedCircleSummary>;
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
        Option.map(({ name, url }) => ({ type: "circle" as const, name, url })),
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
      Option.map(HashMap.get(summaries.replies, replyId), (reply) => ({ kind, ...timing, reply })),
    ),
    Match.when({ kind: "reactionGiven" }, ({ kind, emoji, target }) =>
      Option.map(
        Match.value(target).pipe(
          Match.when({ type: "post" }, ({ id }) =>
            Option.map(HashMap.get(summaries.posts, id), (post) => ({
              type: "post" as const,
              post,
            })),
          ),
          Match.when({ type: "reply" }, ({ id }) =>
            Option.map(HashMap.get(summaries.replies, id), (reply) => ({
              type: "reply" as const,
              reply,
            })),
          ),
          Match.when({ type: "dm" }, ({ id }) =>
            Option.map(HashMap.get(summaries.messages, id), (message) => ({
              type: "dm" as const,
              message,
            })),
          ),
          Match.exhaustive,
        ),
        (resolved) => ({
          kind,
          ...timing,
          emoji: reactionEmojiLabel(emoji, summaries.emojiNames),
          target: resolved,
        }),
      ),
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
  const [posts, replies, messages, members, circles, emojiNames] = yield* Effect.all(
    [
      loadPostSummaries(currentUser, uniqueIds(raw, postIdOf)),
      loadReplySummaries(currentUser, uniqueIds(raw, replyIdOf)),
      loadMessageSummaries(currentUser, uniqueIds(raw, messageIdOf)),
      loadMemberSummaries(currentUser, uniqueIds(raw, memberIdOf)),
      loadCircleSummaries(currentUser, uniqueIds(raw, circleIdOf)),
      loadCustomEmojiNames({ orgId: currentUser.orgId, items: raw }),
    ],
    { concurrency: 6 },
  );
  const summaries = { posts, replies, messages, members, circles, emojiNames };

  return Array.filterMap(items, (collapsed) => resolveEntry({ collapsed, now, summaries }));
});
