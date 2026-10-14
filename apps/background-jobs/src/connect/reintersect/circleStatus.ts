import type { StructureRole } from "#connect/reintersect/structureRun";
import type { ApplyBase } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { circleChatConnectMirrorMutators } from "@reintersect/zero/server";
import { Array, Effect, Either, Option } from "effect";
import { mirroredRowId, targetCircleStatusId } from "#connect/reintersect/structureIds";
import {
  structureCircle,
  structureContext,
  structureSkipped,
  writeStructure,
} from "#connect/reintersect/structureRun";
import { ApplyOutcome } from "#connect/types";

export const applyCircleStatusDelivery = Effect.fn("connect.structure.applyCircleStatus")(
  function* (base: ApplyBase, role: StructureRole) {
    const db = yield* PrismaService;

    const source = yield* db.circleStatus
      .findUnique({ where: { id: base.delivery.sourceRowId } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(source)) return structureSkipped("source_missing");

    const circle = yield* structureCircle(base);
    const run = yield* structureContext(circle);

    if (Option.isNone(run)) return structureSkipped("structure_unavailable");

    const statuses = yield* db.circleStatus.findMany({
      where: { teamId: circle.teamId },
      select: { id: true },
    });
    const examples = yield* Effect.forEach(source.value.examplePostIds, (postId) =>
      mirroredRowId({ targetPeerId: base.targetPeer.id, sourceRow: { postId } }),
    );
    const status = source.value;
    const written = yield* writeStructure(
      run.value.zero.runMutator(circleChatConnectMirrorMutators.mirrorCircleStatus, {
        args: {
          teamId: circle.teamId,
          status: {
            id: targetCircleStatusId({
              sourceStatusId: status.id,
              sourcePeerId: base.sourcePeer.id,
              targetPeerId: base.targetPeer.id,
              targetStatusIds: Array.map(statuses, ({ id }) => id),
            }),
            phase: status.phase,
            label: status.label,
            icon: status.icon,
            state: status.state,
            examplePostIds: Array.getSomes(examples),
            position: status.position,
            reviewedAt: status.reviewedAt?.getTime() ?? null,
            createdAt: status.createdAt.getTime(),
          },
          correction: role === "correction",
        },
        ctx: run.value.ctx,
      }),
    );

    if (Either.isLeft(written)) return structureSkipped(written.left);

    return ApplyOutcome.delivered();
  },
);
