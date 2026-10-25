import type { Prisma } from "@reintersect/database";
import type { ProcessBackfillOptions } from "./types";
import { ActSchema } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { ENGAGED_PHASES } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Record, Schema } from "effect";
import { ENGAGING_ACTS, engagedNow } from "#circleChat/cards/engaged";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { workspaceFilter } from "./mediaDiscovery";

const WRITE_BATCH = 1000;

const PERSON_AUTHOR = {
  kind: { in: ["member", "imported", "external"] },
} satisfies Prisma.ActorWhereInput;

const ENGAGEMENT_CARD_SELECT = {
  id: true,
  engaged: true,
  phase: true,
  phaseSource: true,
  members: {
    where: { messageCount: { gt: 0 } },
    select: { memberId: true, messageCount: true },
  },
  statusChanges: {
    where: { OR: [{ toPhase: { in: [...ENGAGED_PHASES] } }, { source: "person" }] },
    select: { toPhase: true, source: true },
    take: 1,
  },
} satisfies Prisma.ConversationCardSelect;

interface WriteEngagedOptions {
  readonly ids: ReadonlyArray<string>;
  readonly where: Prisma.ConversationCardWhereInput;
  readonly engaged: boolean;
}

const writeEngaged = Effect.fn("backfills.conversationEngagement.write")(function* ({
  ids,
  where,
  engaged,
}: WriteEngagedOptions) {
  const db = yield* PrismaService;

  const written = yield* Effect.forEach(Array.chunksOf(ids, WRITE_BATCH), (chunk) =>
    db.conversationCard.updateMany({ where: { ...where, id: { in: chunk } }, data: { engaged } }),
  );

  return Array.reduce(written, 0, (total, { count }) => total + count);
});

export const writeConversationEngagement = Effect.fn("backfills.conversationEngagement.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;
    const readAtMs = yield* Clock.currentTimeMillis;

    yield* Effect.annotateCurrentSpan("teamId", request.target.id);

    const circle = yield* db.team
      .findFirst({
        where: {
          AND: [{ id: request.target.id, kind: "chat" }, { orgId: workspaceFilter(request.scope) }],
        },
        select: { id: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(circle)) {
      return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
    }

    const teamId = circle.value.id;
    const [cards, acted, authored] = yield* Effect.all(
      [
        db.conversationCard.findMany({
          where: { teamId, createdAt: { lte: request.cutoff } },
          select: ENGAGEMENT_CARD_SELECT,
        }),
        db.messageActLog.findMany({
          where: {
            teamId,
            acts: { hasSome: [...ENGAGING_ACTS] },
            message: { post: { teamId }, author: PERSON_AUTHOR, internal: false },
          },
          select: { acts: true, message: { select: { postId: true } } },
        }),
        db.teamMessageBoardPostComment.groupBy({
          by: ["postId", "authorId"],
          where: { ...PUBLISHED_COMMENT, post: { teamId }, author: PERSON_AUTHOR, internal: false },
          _count: { _all: true },
        }),
      ],
      { concurrency: 3 },
    );

    if (!Array.isNonEmptyReadonlyArray(cards)) {
      return { status: "skipped", reason: "no_cards" } as const;
    }

    const actsByPost = Record.map(
      Array.groupBy(
        Array.filterMap(acted, ({ acts, message }) =>
          Option.map(Option.fromNullable(message.postId), (postId) => ({
            postId,
            acts: Array.filter(acts, Schema.is(ActSchema)),
          })),
        ),
        ({ postId }) => postId,
      ),
      (rows) => Array.flatMap(rows, ({ acts }) => acts),
    );
    const authorsByPost = Record.map(
      Array.groupBy(
        Array.filterMap(authored, ({ postId, authorId, _count }) =>
          Option.map(Option.fromNullable(postId), (id) => ({
            postId: id,
            authorId,
            messages: _count._all,
          })),
        ),
        ({ postId }) => postId,
      ),
      (rows) => ({
        authorIds: Array.map(rows, ({ authorId }) => authorId),
        messages: Array.reduce(rows, 0, (total, { messages }) => total + messages),
      }),
    );
    const computed = Array.map(cards, (card) => {
      const authors = Option.getOrElse(Record.get(authorsByPost, card.id), () => ({
        authorIds: [],
        messages: 0,
      }));

      return {
        card,
        engaged: engagedNow({
          acts: Option.getOrElse(Record.get(actsByPost, card.id), () => []),
          authorIds: [...Array.map(card.members, ({ memberId }) => memberId), ...authors.authorIds],
          personMessageCount: Math.max(
            Array.reduce(card.members, 0, (total, { messageCount }) => total + messageCount),
            authors.messages,
          ),
          phases: [card.phase, ...Array.map(card.statusChanges, ({ toPhase }) => toPhase)],
          setByPerson:
            card.phaseSource === "person" ||
            Array.some(card.statusChanges, ({ source }) => source === "person"),
        }),
      };
    });
    const [unengaged, engaged] = Array.partition(computed, (entry) => entry.engaged);

    yield* writeEngaged({
      ids: Array.filterMap(engaged, ({ card }) =>
        Option.liftPredicate(card.id, () => !card.engaged),
      ),
      where: { engaged: false },
      engaged: true,
    });
    yield* writeEngaged({
      ids: Array.filterMap(unengaged, ({ card }) =>
        Option.liftPredicate(card.id, () => card.engaged),
      ),
      where: { engaged: true, updatedAt: { lte: new Date(readAtMs) } },
      engaged: false,
    });

    return {
      status: "succeeded",
      metrics: { engaged: engaged.length, unengaged: unengaged.length },
    } as const;
  },
);
