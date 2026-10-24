import type { ProcessBackfillOptions } from "./types";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { writeConversationSurface } from "@reintersect/database/circleChat/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { Array, Duration, Effect, Option, Schema } from "effect";
import {
  StampCursorSchema,
  settleBackfilledPhases,
  stampCircleStep,
} from "./circleChatSurfacesRows";
import { workspaceFilter } from "./mediaDiscovery";

const SURFACE_CONVERSATIONS_PER_STEP = 50;

const SURFACE_STEP_TIMEOUT_MS = 120_000;

const SurfaceCheckpointSchema = Schema.Struct({
  phase: Schema.Literal("stamp", "surface"),
  ...StampCursorSchema.fields,
  comments: Schema.Number,
  uploads: Schema.Number,
  cards: Schema.Number,
  members: Schema.Number,
  anchors: Schema.Number,
});

type SurfaceCheckpoint = typeof SurfaceCheckpointSchema.Type;

const UNSTARTED: SurfaceCheckpoint = {
  phase: "stamp",
  after: null,
  reply: null,
  comments: 0,
  uploads: 0,
  cards: 0,
  members: 0,
  anchors: 0,
};

const surfaceRowCounts = Effect.fn("backfills.circleChatSurfaces.rowCounts")(function* (
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const members = yield* db.conversationMember.count({ where: { postId: { in: [...postIds] } } });
  const anchors = yield* db.circleStreamEntry.count({ where: { postId: { in: [...postIds] } } });

  return { members, anchors };
});

interface SurfaceConversationsOptions {
  readonly teamId: string;
  readonly cutoff: Date;
  readonly checkpoint: SurfaceCheckpoint;
}

const surfaceConversations = Effect.fn("backfills.circleChatSurfaces.surfaceConversations")(
  function* ({ teamId, cutoff, checkpoint }: SurfaceConversationsOptions) {
    const db = yield* PrismaService;

    const posts = yield* db.teamMessageBoardPost.findMany({
      where: {
        teamId,
        id: checkpoint.after === null ? undefined : { gt: checkpoint.after },
        createdAt: { lte: cutoff },
        fromChat: false,
        mergedIntoPostId: null,
      },
      select: {
        id: true,
        title: true,
        aiGeneratedTitle: true,
        feedEvent: { select: { id: true } },
        card: { select: { id: true } },
      },
      orderBy: { id: "asc" },
      take: SURFACE_CONVERSATIONS_PER_STEP,
    });
    const postIds = Array.map(posts, ({ id }) => id);
    const before = yield* surfaceRowCounts(postIds);
    const surfaced = yield* Effect.forEach(posts, (post) =>
      writeConversationSurface({
        postId: post.id,
        title: surfaceTitle(post),
        feedEventId: Option.map(Option.fromNullable(post.feedEvent), ({ id }) => id),
        engaged: true,
      }).pipe(
        Effect.map((rows) => ({ id: post.id, fresh: post.card === null && Option.isSome(rows) })),
      ),
    );
    const freshCardIds = Array.filterMap(surfaced, ({ id, fresh }) =>
      fresh ? Option.some(id) : Option.none(),
    );

    yield* settleBackfilledPhases({
      cardIds: freshCardIds,
      quietBefore: new Date(cutoff.getTime() - Duration.toMillis(QUIET_AFTER)),
    }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(freshCardIds)));
    const written = yield* surfaceRowCounts(postIds);

    return {
      finished: posts.length < SURFACE_CONVERSATIONS_PER_STEP,
      checkpoint: {
        ...checkpoint,
        after: Option.getOrElse(
          Option.map(Array.last(posts), ({ id }) => id),
          () => checkpoint.after,
        ),
        cards: checkpoint.cards + freshCardIds.length,
        members: checkpoint.members + written.members - before.members,
        anchors: checkpoint.anchors + written.anchors - before.anchors,
      },
    };
  },
);

export const processCircleChatSurfaces = Effect.fn("backfills.circleChatSurfaces.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("teamId", request.target.id);

    const checkpoint = yield* Schema.decodeUnknown(Schema.NullOr(SurfaceCheckpointSchema))(
      request.checkpoint,
    );

    return yield* db.$transaction(
      Effect.gen(function* () {
        const circle = yield* db.team
          .findFirst({
            where: {
              id: request.target.id,
              createdAt: { lte: request.cutoff },
              orgId: workspaceFilter(request.scope),
            },
            select: { id: true },
          })
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isNone(circle))
          return { status: "skipped", reason: "missing_or_out_of_scope" } as const;

        yield* db.$queryRaw(
          Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${circle.value.id} FOR NO KEY UPDATE`,
        );

        const current = checkpoint ?? UNSTARTED;

        if (current.phase === "stamp") {
          const stamped = yield* stampCircleStep({
            teamId: circle.value.id,
            cutoff: request.cutoff,
            cursor: current,
          });
          const position = stamped.finished
            ? { phase: "surface" as const, after: null, reply: null }
            : stamped.cursor;

          return {
            status: "pending",
            checkpoint: {
              ...current,
              ...position,
              comments: current.comments + stamped.comments,
              uploads: current.uploads + stamped.uploads,
            },
          } as const;
        }

        const step = yield* surfaceConversations({
          teamId: circle.value.id,
          cutoff: request.cutoff,
          checkpoint: current,
        });

        if (!step.finished) return { status: "pending", checkpoint: step.checkpoint } as const;

        const { comments, uploads, cards, members, anchors } = step.checkpoint;

        if (comments + uploads + cards + members + anchors === 0)
          return { status: "skipped", reason: "nothing_to_write" } as const;

        return {
          status: "succeeded",
          metrics: { comments, uploads, cards, members, anchors },
        } as const;
      }),
      { timeout: SURFACE_STEP_TIMEOUT_MS },
    );
  },
);
