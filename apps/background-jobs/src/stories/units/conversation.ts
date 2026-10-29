import type { ActorKind } from "@reintersect/database/generatedClient";
import type { StoryUnitPageOptions, StoryUnitSourceOptions } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { VOICE_MEMO_TEXT_SELECT } from "#ai/voiceMemoTexts";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { loadConversationGates } from "#stories/access/gateOf";
import { feedCursor, storyUnitOf, storyUnitPageOf } from "./draft.ts";
import { conversationEligibility } from "./eligibility.ts";
import { loadUnitEntityKeys, loadUnitResourceKeys, unitKeysOf } from "./featureKeys.ts";
import { memoMessageText, memoUnitTexts, NO_STORY_MEMOS } from "./memos.ts";
import { CONVERSATION_TEXT_MESSAGES, conversationUnitText } from "./text.ts";
import { conversationUnitKey } from "./types.ts";

const PERSON_ACTOR_KINDS = [
  "member",
  "imported",
  "external",
] as const satisfies ReadonlyArray<ActorKind>;

const PERSON_KINDS = HashSet.fromIterable<ActorKind>(PERSON_ACTOR_KINDS);

const PERSON_MESSAGE = {
  ...PUBLISHED_COMMENT,
  internal: false,
  author: { kind: { in: [...PERSON_ACTOR_KINDS] } },
} satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const CONVERSATION_UNIT_SELECT = {
  id: true,
  titleText: true,
  whereStands: true,
  agreedStatement: true,
  lastMessageAt: true,
  createdAt: true,
  members: { where: { participant: true }, select: { memberId: true } },
  post: {
    select: {
      content: true,
      fromChat: true,
      mergedIntoPostId: true,
      author: { select: { kind: true } },
      currentDecision: { select: { titleText: true } },
      comments: {
        where: PERSON_MESSAGE,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: CONVERSATION_TEXT_MESSAGES,
        select: { content: true, voiceMemos: { select: VOICE_MEMO_TEXT_SELECT } },
      },
    },
  },
} satisfies Prisma.ConversationCardSelect;

export const conversationUnits = Effect.fn("stories.units.conversations")(function* ({
  organizationId,
  ids,
}: StoryUnitSourceOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return [];

  const postIds = Array.dedupe(ids);
  const rows = yield* db.conversationCard.findMany({
    where: { id: { in: postIds }, team: { orgId: organizationId } },
    select: CONVERSATION_UNIT_SELECT,
  });
  const entityKeys = yield* loadUnitEntityKeys({
    organizationId,
    where: { OR: [{ postId: { in: postIds } }, { reply: { postId: { in: postIds } } }] },
    sourceOf: (row) =>
      Option.orElse(Option.fromNullable(row.postId), () => Option.fromNullable(row.reply?.postId)),
  });
  const resourceKeys = yield* loadUnitResourceKeys({
    where: { organizationId, postId: { in: postIds } },
    sourceOf: (row) => Option.fromNullable(row.postId),
  });
  const gates = yield* loadConversationGates({ organizationId, ids: postIds });

  return Array.filterMap(rows, (row) =>
    Option.map(HashMap.get(gates, row.id), (gate) => {
      const opener = Option.liftPredicate(
        row.post,
        (post) => !post.fromChat && HashSet.has(PERSON_KINDS, post.author.kind),
      );
      const openerText = Option.toArray(
        Option.map(opener, ({ content }) => memoMessageText({ content, memos: NO_STORY_MEMOS })),
      );

      return storyUnitOf({
        organizationId,
        kind: "conversation",
        sourceKey: conversationUnitKey(row.id),
        sourceId: row.id,
        gate,
        eligibility: conversationEligibility({ merged: row.post.mergedIntoPostId !== null }),
        text: conversationUnitText({
          title: row.titleText,
          whereStands: Option.fromNullable(row.whereStands),
          agreedStatement: Option.fromNullable(row.agreedStatement),
          decisionTitle: Option.map(
            Option.fromNullable(row.post.currentDecision),
            ({ titleText }) => titleText,
          ),
          messages: Array.appendAll(
            openerText,
            Array.map(row.post.comments, ({ content, voiceMemos }) =>
              memoMessageText({ content, memos: memoUnitTexts(voiceMemos) }),
            ),
          ),
        }),
        startedAt: row.createdAt,
        lastActivityAt: row.lastMessageAt,
        participantIds: Array.map(row.members, ({ memberId }) => memberId),
        entityKeys: unitKeysOf(entityKeys, row.id),
        resourceKeys: unitKeysOf(resourceKeys, row.id),
      });
    }),
  );
});

export const conversationUnitPage = Effect.fn("stories.units.conversationPage")(function* ({
  organizationId,
  after,
  limit,
}: StoryUnitPageOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.conversationCard.findMany({
    where: {
      team: { orgId: organizationId },
      ...Option.match(after, {
        onNone: () => ({}),
        onSome: ({ at, id }) => ({
          OR: [{ updatedAt: { gt: new Date(at) } }, { updatedAt: new Date(at), id: { gt: id } }],
        }),
      }),
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, updatedAt: true },
  });
  const units = yield* conversationUnits({
    organizationId,
    ids: Array.map(rows, ({ id }) => id),
  });

  return storyUnitPageOf({
    after,
    limit,
    rows,
    units,
    cursorOf: ({ id, updatedAt }) => feedCursor(updatedAt, id),
  });
});
