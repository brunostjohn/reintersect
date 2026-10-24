import type { PrismaClient } from "@reintersect/database/generatedClient";
import {
  bumpLatestStreamEntryId,
  CHAT_CAPABLE_PEER_SELECT,
} from "@reintersect/database/circleChat/prisma";
import { PrismaClientService, PrismaService } from "@reintersect/database/effect";
import { Array, Effect, HashMap, Option, Order, pipe, Record, Schema } from "effect";
import { isChatCapableCircle } from "#circleChat/connected";
import { conversationSurfaceRows, isVisibleConversation } from "#circleChat/rows";

const SeedTitleSchema = Schema.Struct({
  content: Schema.Array(
    Schema.Struct({
      content: Schema.optionalWith(Schema.Array(Schema.Struct({ text: Schema.String })), {
        default: () => [],
      }),
    }),
  ),
});

interface SeedTitleSource {
  readonly title: unknown;
  readonly aiGeneratedTitle: string | null;
}

const seedSurfaceTitle = ({ title, aiGeneratedTitle }: SeedTitleSource) =>
  pipe(
    Schema.decodeUnknownOption(SeedTitleSchema)(title),
    Option.map(({ content }) =>
      Array.join(
        Array.map(content, (paragraph) =>
          Array.join(
            Array.map(paragraph.content, (node) => node.text),
            "",
          ),
        ),
        " ",
      )
        .replace(/\s+/g, " ")
        .trim(),
    ),
    Option.filter((titleText) => titleText !== ""),
    Option.match({
      onSome: (titleText) => ({ titleText, titleSource: "person" as const }),
      onNone: () => ({
        titleText: aiGeneratedTitle?.trim() ?? "",
        titleSource: "machine" as const,
      }),
    }),
  );

export const writeSeedConversationSurfaces = Effect.fn("seed.writeConversationSurfaces")(function* (
  teamIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { teamId: { in: [...teamIds] } },
    orderBy: { id: "asc" },
    select: {
      id: true,
      teamId: true,
      createdAt: true,
      fromChat: true,
      appStreamId: true,
      promotedAt: true,
      title: true,
      aiGeneratedTitle: true,
      author: { select: { kind: true, memberId: true } },
      team: { select: { kind: true, connectPeer: { select: CHAT_CAPABLE_PEER_SELECT } } },
      feedEvent: { select: { id: true } },
    },
  });
  const visible = Array.filter(posts, isVisibleConversation);
  if (Array.isEmptyArray(visible)) return;

  const replies = yield* Effect.forEach(Array.chunksOf(visible, 500), (batch) =>
    db.teamMessageBoardPostComment.groupBy({
      by: ["postId", "authorId"],
      where: { postId: { in: Array.map(batch, ({ id }) => id) }, internal: false },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
  ).pipe(Effect.map(Array.flatten));
  const actors = yield* Effect.forEach(
    Array.chunksOf(Array.dedupe(Array.map(replies, ({ authorId }) => authorId)), 500),
    (ids) =>
      db.actor.findMany({
        where: { id: { in: ids } },
        select: { id: true, kind: true, memberId: true },
      }),
  ).pipe(Effect.map(Array.flatten));
  const actorMembers = HashMap.fromIterable(
    Array.filterMap(actors, (actor) =>
      Option.map(
        Option.filter(Option.fromNullable(actor.memberId), () => actor.kind === "member"),
        (memberId) => [actor.id, memberId] as const,
      ),
    ),
  );
  const repliesByPost = Array.groupBy(
    Array.filterMap(replies, (reply) =>
      Option.map(Option.fromNullable(reply.postId), (postId) => ({ ...reply, postId })),
    ),
    ({ postId }) => postId,
  );
  const rows = Array.filterMap(visible, (post) => {
    const replyTimes = Array.filterMap(repliesByPost[post.id] ?? [], (row) =>
      Option.map(Option.fromNullable(row._max.createdAt), (lastMessageAt) => ({
        row,
        lastMessageAt,
      })),
    );
    const author = Option.filter(
      Option.fromNullable(post.author.memberId),
      () => post.author.kind === "member",
    ).pipe(
      Option.map((memberId) => ({ memberId, messageCount: 1, lastMessageAt: post.createdAt })),
    );

    return conversationSurfaceRows({
      post,
      title: seedSurfaceTitle(post),
      team: { kind: post.team.kind, chatCapable: isChatCapableCircle(post.team) },
      feedEventId: Option.map(Option.fromNullable(post.feedEvent), ({ id }) => id),
      participants: [
        ...Option.toArray(author),
        ...Array.filterMap(replyTimes, ({ row, lastMessageAt }) =>
          Option.map(HashMap.get(actorMembers, row.authorId), (memberId) => ({
            memberId,
            messageCount: row._count._all,
            lastMessageAt,
          })),
        ),
      ],
      lastReplyAt: Array.match(replyTimes, {
        onEmpty: () => Option.none<Date>(),
        onNonEmpty: (times) =>
          Option.some(
            Array.max(
              Array.map(times, ({ lastMessageAt }) => lastMessageAt),
              Order.Date,
            ),
          ),
      }),
      engaged: true,
    });
  });

  yield* Effect.forEach(
    Array.chunksOf(
      Array.map(rows, ({ card }) => card),
      500,
    ),
    (data) => db.conversationCard.createMany({ data, skipDuplicates: true }),
  );
  yield* Effect.forEach(
    Array.chunksOf(
      Array.flatMap(rows, ({ members }) => members),
      500,
    ),
    (data) => db.conversationMember.createMany({ data, skipDuplicates: true }),
  );
  const anchors = Array.filterMap(rows, ({ anchor }) => anchor);
  yield* Effect.forEach(Array.chunksOf(anchors, 500), (data) =>
    db.circleStreamEntry.createMany({ data, skipDuplicates: true }),
  );
  yield* Effect.forEach(
    Record.values(Array.groupBy(anchors, ({ teamId }) => teamId)),
    (entries) =>
      bumpLatestStreamEntryId({
        teamId: entries[0].teamId,
        entryId: Array.max(
          Array.map(entries, ({ id }) => id),
          Order.string,
        ),
      }),
    { discard: true },
  );
});

export const seedConversationSurfaces = (db: PrismaClient, teamIds: ReadonlyArray<string>) =>
  writeSeedConversationSurfaces(teamIds).pipe(
    Effect.provide(PrismaService.Default),
    Effect.provideService(PrismaClientService, db),
    Effect.runPromise,
  );
