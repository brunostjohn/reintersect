import type { SourceCard } from "#connect/reintersect/card";
import type { StructureRole } from "#connect/reintersect/structureRun";
import type { ApplyBase } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import {
  circleChatConnectCorrectionMutators,
  circleChatConnectMirrorMutators,
} from "@reintersect/zero/server";
import { Array, Effect, Either, HashSet, Match, Option } from "effect";
import { ORIGIN_ACTOR_SELECT } from "#connect/actors";
import { loadSourceCard, mirroredCard } from "#connect/reintersect/card";
import {
  mirroredRowId,
  structureCorrectionId,
  targetCircleStatusId,
} from "#connect/reintersect/structureIds";
import {
  correctionActor,
  scheduleStructureFollowUps,
  structureCircle,
  structureContext,
  structureSkipped,
  writeStructure,
} from "#connect/reintersect/structureRun";
import { ApplyOutcome } from "#connect/types";

const lastCorrectionActor = Effect.fn("connect.structure.lastCorrectionActor")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.conversationCorrection.findFirst({
    where: { OR: [{ fromPostId: postId }, { toPostId: postId }], actorId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { actor: { select: ORIGIN_ACTOR_SELECT } },
  });

  return Option.flatMap(Option.fromNullable(row), ({ actor }) => Option.fromNullable(actor));
});

interface CardCorrectionPlanOptions {
  readonly base: ApplyBase;
  readonly source: SourceCard;
  readonly hostPostId: string;
  readonly hostTeamId: string;
}

const cardCorrectionPlan = Effect.fn("connect.structure.cardCorrectionPlan")(function* ({
  base,
  source,
  hostPostId,
  hostTeamId,
}: CardCorrectionPlanOptions) {
  const db = yield* PrismaService;

  const host = yield* db.conversationCard.findUniqueOrThrow({
    where: { id: hostPostId },
    select: {
      titleText: true,
      phase: true,
      circleStatusId: true,
      post: { select: { mergedIntoPostId: true } },
    },
  });
  const statuses = yield* db.circleStatus.findMany({
    where: { teamId: hostTeamId },
    select: { id: true },
  });
  const statusIds = Array.map(statuses, ({ id }) => id);
  const circleStatusId = Option.getOrNull(
    Option.filter(
      Option.map(Option.fromNullable(source.circleStatusId), (sourceStatusId) =>
        targetCircleStatusId({
          sourceStatusId,
          sourcePeerId: base.sourcePeer.id,
          targetPeerId: base.targetPeer.id,
          targetStatusIds: statusIds,
        }),
      ),
      (statusId) => Array.contains(statusIds, statusId),
    ),
  );
  const mergeTarget = yield* Effect.transposeMapOption(
    Option.fromNullable(source.post.mergedIntoPostId),
    (postId) => mirroredRowId({ targetPeerId: base.targetPeer.id, sourceRow: { postId } }),
  );
  const mergedIntoPostId = Option.match(mergeTarget, {
    onNone: () => Option.some<string | null>(null),
    onSome: (mapped) => Option.map(mapped, (postId): string | null => postId),
  });
  const latestPersonChange = Array.findFirst(
    source.statusChanges,
    ({ source: changeSource }) => changeSource === "person",
  );
  const key = (part: string) => structureCorrectionId(base.delivery.id, part);

  return {
    rename: Option.getOrNull(
      Option.liftPredicate(
        { titleText: source.titleText, correctionId: key("rename") },
        () => source.titleSource === "person" && source.titleText !== host.titleText,
      ),
    ),
    status: Option.getOrNull(
      Option.liftPredicate(
        {
          phase: source.phase,
          circleStatusId,
          changeId: Option.getOrElse(
            Option.map(latestPersonChange, ({ id }) => id),
            () => key("status-change"),
          ),
          correctionId: key("status"),
        },
        () =>
          source.phaseSource === "person" &&
          (source.phase !== host.phase || circleStatusId !== host.circleStatusId),
      ),
    ),
    merge: Option.getOrNull(
      Option.flatMap(mergedIntoPostId, (target) =>
        Option.liftPredicate(
          { mergedIntoPostId: target, correctionId: key("merge") },
          () => target !== host.post.mergedIntoPostId,
        ),
      ),
    ),
  };
});

export const applyCardDelivery = Effect.fn("connect.structure.applyCard")(function* (
  base: ApplyBase,
  role: StructureRole,
) {
  const db = yield* PrismaService;

  const source = yield* loadSourceCard(base.delivery.sourceRowId);

  if (Option.isNone(source)) return structureSkipped("source_missing");

  const postId = yield* mirroredRowId({
    targetPeerId: base.targetPeer.id,
    sourceRow: { postId: source.value.id },
  });

  if (Option.isNone(postId)) return structureSkipped("not_mirrored");

  const circle = yield* structureCircle(base);
  const run = yield* structureContext(circle);

  if (Option.isNone(run)) return structureSkipped("structure_unavailable");

  const { zero, ctx } = run.value;
  const written: Either.Either<ReadonlyArray<string>, string> = yield* Match.value(role).pipe(
    Match.when("mirror", () =>
      Effect.gen(function* () {
        const card = yield* mirroredCard({
          base,
          card: source.value,
          targetTeamId: circle.teamId,
          targetPostId: postId,
        });
        const known = yield* db.conversationStatusChange.findMany({
          where: { id: { in: Array.map(card.statusChanges, ({ id }) => id) } },
          select: { id: true },
        });
        const knownIds = HashSet.fromIterable(Array.map(known, ({ id }) => id));
        const fresh = Array.filterMap(card.statusChanges, ({ id }) =>
          Option.liftPredicate(id, () => !HashSet.has(knownIds, id)),
        );
        const mirrored = yield* writeStructure(
          zero.runMutator(circleChatConnectMirrorMutators.mirrorCard, {
            args: { teamId: circle.teamId, postId: postId.value, card },
            ctx,
          }),
        );

        return Either.map(mirrored, (): ReadonlyArray<string> => fresh);
      }),
    ),
    Match.orElse(() =>
      Effect.gen(function* () {
        const plan = yield* cardCorrectionPlan({
          base,
          source: source.value,
          hostPostId: postId.value,
          hostTeamId: circle.teamId,
        });

        if (plan.rename === null && plan.status === null && plan.merge === null) {
          return Either.left<string>("unchanged");
        }

        const originActor = yield* lastCorrectionActor(source.value.id);
        const actor = yield* correctionActor(base, originActor);

        return yield* writeStructure(
          zero.runMutator(circleChatConnectCorrectionMutators.applyCardCorrection, {
            args: { teamId: circle.teamId, postId: postId.value, actorId: actor.id, ...plan },
            ctx,
          }),
        ).pipe(Effect.map(Either.map((): ReadonlyArray<string> => [])));
      }),
    ),
  );

  if (Either.isLeft(written)) return structureSkipped(written.left);

  yield* scheduleStructureFollowUps({
    teamId: circle.teamId,
    cardPostIds: [postId.value],
    refreshCards: role === "correction",
    messageIds: [],
    firstFiled: [],
    statusChanges: Array.map(written.right, (changeId) => ({ postId: postId.value, changeId })),
  });

  return ApplyOutcome.delivered();
});
