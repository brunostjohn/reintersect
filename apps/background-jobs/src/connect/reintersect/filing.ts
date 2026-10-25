import type { StructureRole } from "#connect/reintersect/structureRun";
import type { ApplyBase } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import {
  circleChatConnectCorrectionMutators,
  circleChatConnectMirrorMutators,
} from "@reintersect/zero/server";
import { Array, Effect, Either, Match, Option } from "effect";
import { ORIGIN_ACTOR_SELECT } from "#connect/actors";
import { sharedConversation } from "#connect/reintersect/conversation";
import { mirroredRowId, structureCorrectionId } from "#connect/reintersect/structureIds";
import {
  correctionActor,
  scheduleStructureFollowUps,
  structureCircle,
  structureContext,
  structureSkipped,
  writeStructure,
} from "#connect/reintersect/structureRun";
import { ApplyOutcome } from "#connect/types";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const loadSourceFiling = Effect.fn("connect.structure.loadSourceFiling")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: messageId, ...PUBLISHED_COMMENT },
    select: { id: true, postId: true, filing: true, streamEntry: { select: { id: true } } },
  });

  return Option.filter(Option.fromNullable(message), ({ streamEntry }) => streamEntry !== null);
});

const lastPersonActor = Effect.fn("connect.structure.lastPersonActor")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.messagePlacementLog.findFirst({
    where: { messageId, source: "person", actorId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { actor: { select: ORIGIN_ACTOR_SELECT } },
  });

  return Option.flatMap(Option.fromNullable(row), ({ actor }) => Option.fromNullable(actor));
});

export const applyFilingDelivery = Effect.fn("connect.structure.applyFiling")(function* (
  base: ApplyBase,
  role: StructureRole,
) {
  const db = yield* PrismaService;

  const source = yield* loadSourceFiling(base.delivery.sourceRowId);

  if (Option.isNone(source)) return structureSkipped("source_missing");
  if (role === "correction" && source.value.filing !== "corrected") {
    return structureSkipped("not_a_correction");
  }

  const messageId = yield* mirroredRowId({
    targetPeerId: base.targetPeer.id,
    sourceRow: { commentId: source.value.id },
  });

  if (Option.isNone(messageId)) return structureSkipped("not_mirrored");

  const toPostId: Either.Either<string | null, string> = yield* Option.match(
    Option.fromNullable(source.value.postId),
    {
      onNone: () => Effect.succeed(Either.right(null)),
      onSome: (postId) => sharedConversation(base, postId),
    },
  );

  if (Either.isLeft(toPostId)) return structureSkipped(toPostId.left);

  const circle = yield* structureCircle(base);
  const run = yield* structureContext(circle);

  if (Option.isNone(run)) return structureSkipped("structure_unavailable");

  const before = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: messageId.value },
    select: { postId: true, filing: true, authorId: true },
  });
  const { zero, ctx } = run.value;
  const written: Either.Either<unknown, string> = yield* Match.value(role).pipe(
    Match.when("mirror", () =>
      writeStructure(
        zero.runMutator(circleChatConnectMirrorMutators.mirrorFiling, {
          args: {
            teamId: circle.teamId,
            messageId: messageId.value,
            toPostId: toPostId.right,
            filing: source.value.filing,
          },
          ctx,
        }),
      ),
    ),
    Match.orElse(() =>
      Effect.gen(function* () {
        const originActor = yield* lastPersonActor(source.value.id);
        const actor = yield* correctionActor(base, originActor);

        return yield* writeStructure(
          zero.runMutator(circleChatConnectCorrectionMutators.applyFilingCorrection, {
            args: {
              teamId: circle.teamId,
              messageId: messageId.value,
              toPostId: toPostId.right,
              correctionId: structureCorrectionId(base.delivery.id, messageId.value),
              actorId: actor.id,
            },
            ctx,
          }),
        );
      }),
    ),
  );

  if (Either.isLeft(written)) return structureSkipped(written.left);

  const touched = Array.dedupe(
    Array.filterMap([before?.postId ?? null, toPostId.right], Option.fromNullable),
  );

  yield* scheduleStructureFollowUps({
    teamId: circle.teamId,
    cardPostIds: touched,
    refreshCards: role === "correction",
    messageIds: [messageId.value],
    firstFiled: Option.toArray(
      Option.flatMap(Option.fromNullable(before), ({ filing, authorId }) =>
        Option.liftPredicate(
          { commentId: messageId.value, actorId: authorId },
          () =>
            role === "mirror" &&
            source.value.filing === "machine" &&
            filing === "pending" &&
            toPostId.right !== null,
        ),
      ),
    ),
    statusChanges: [],
  });

  return ApplyOutcome.delivered();
});
