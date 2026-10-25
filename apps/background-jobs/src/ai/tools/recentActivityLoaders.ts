import type { JSONContent } from "@tiptap/core";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import type {
  CircleSummary,
  MemberSummary,
  MessageSummary,
  PostSummary,
} from "./recentActivityOutput";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { getMessagePermalink, getPersonPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap } from "effect";
import { documentVoiceMemoTexts } from "#ai/voiceMemoTexts";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { formatConversationAuthor, formatDisplayName } from "./lib";
import {
  circleSelect,
  conversationRefOf,
  conversationSelect,
  snippetOf,
  whenAny,
} from "./recentActivityConversation";

const userNameSelect = { select: { firstName: true, lastName: true, name: true } } as const;

export const loadPostSummaries = Effect.fn("ai.GetRecentActivity.loadPosts")(function* (
  currentUser: ReintersectSearchSubject,
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* whenAny(postIds, (ids) =>
    db.teamMessageBoardPost.findMany({
      where: { id: { in: ids }, team: activeCircleWhere(currentUser) },
      select: {
        ...conversationSelect,
        content: true,
        author: { select: ACTOR_IDENTITY_SELECT },
      },
    }),
  );

  return yield* Effect.forEach(posts, (post) =>
    Effect.all([
      conversationRefOf(post),
      convertToPlainText("posts", post.content as JSONContent, { assetMarkers: true }),
    ]).pipe(
      Effect.map(([{ postId, title, phase, url, circle }, text]): [string, PostSummary] => [
        postId,
        {
          postId,
          title,
          phase,
          snippet: snippetOf(text),
          authorName: formatConversationAuthor(post.author),
          url,
          circle,
        },
      ]),
    ),
  ).pipe(Effect.map(HashMap.fromIterable));
});

export const loadMessageSummaries = Effect.fn("ai.GetRecentActivity.loadMessages")(function* (
  currentUser: ReintersectSearchSubject,
  messageIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const messages = yield* whenAny(messageIds, (ids) =>
    db.memberChatMessage.findMany({
      where: {
        ...PUBLISHED_DM,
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

  const voiceMemos = yield* documentVoiceMemoTexts({
    organizationId: currentUser.orgId,
    documents: Array.map(messages, ({ content }) => content as JSONContent),
  });

  return yield* Effect.forEach(messages, (message) =>
    convertToPlainText("messages", message.content as JSONContent, {
      assetMarkers: true,
      voiceMemos,
    }).pipe(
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

export const loadMemberSummaries = Effect.fn("ai.GetRecentActivity.loadMembers")(function* (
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

export const loadCircleSummaries = Effect.fn("ai.GetRecentActivity.loadCircles")(function* (
  currentUser: ReintersectSearchSubject,
  circleIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const circles = yield* whenAny(circleIds, (ids) =>
    db.team.findMany({
      where: { id: { in: ids }, ...activeCircleWhere(currentUser) },
      select: circleSelect.select,
    }),
  );

  return HashMap.fromIterable(
    Array.map(circles, (circle): [string, CircleSummary] => [circle.id, circle]),
  );
});
