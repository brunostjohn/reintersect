import type { Prisma, StructuringTombstoneKind } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";

interface TombstoneTarget {
  readonly organizationId: string;
  readonly teamId: string;
  readonly entityId: string;
}

interface InsertTombstonesOptions {
  readonly kind: StructuringTombstoneKind;
  readonly targets: ReadonlyArray<TombstoneTarget>;
}

interface PurgeTrainingInputsOptions {
  readonly kind: StructuringTombstoneKind;
  readonly entityIds: ReadonlyArray<string>;
}

const purgeTrainingInputs = Effect.fn("circleTimeline.purgeTrainingInputs")(function* ({
  kind,
  entityIds,
}: PurgeTrainingInputsOptions) {
  const db = yield* PrismaService;

  const ids = [...entityIds];

  if (kind === "conversation") {
    yield* db.placementInputSnapshot.deleteMany({ where: { postIds: { hasSome: ids } } });

    return;
  }

  yield* db.placementInputSnapshot.deleteMany({ where: { messageIds: { hasSome: ids } } });
  yield* db.referenceContextRun.deleteMany({ where: { inputMessageIds: { hasSome: ids } } });
});

const insertTombstones = Effect.fn("circleTimeline.insertTombstones")(function* ({
  kind,
  targets,
}: InsertTombstonesOptions) {
  const db = yield* PrismaService;

  const deletedAt = new Date(yield* Clock.currentTimeMillis);

  if (!Array.isNonEmptyReadonlyArray(targets)) return;

  yield* db.structuringTombstone.createMany({
    data: Array.map(targets, (target) => ({ ...target, kind, deletedAt })),
    skipDuplicates: true,
  });
  yield* purgeTrainingInputs({
    kind,
    entityIds: Array.dedupe(Array.map(targets, ({ entityId }) => entityId)),
  });
});

export const recordConversationTombstone = (target: TombstoneTarget) =>
  insertTombstones({ kind: "conversation", targets: [target] });

export const recordMessageTombstones = Effect.fn("circleTimeline.recordMessageTombstones")(
  function* (messages: Prisma.TeamMessageBoardPostCommentWhereInput) {
    const db = yield* PrismaService;

    const entries = yield* db.circleStreamEntry.findMany({
      where: { message: messages },
      select: { teamId: true, messageId: true, team: { select: { orgId: true } } },
    });

    yield* insertTombstones({
      kind: "message",
      targets: Array.filterMap(entries, ({ teamId, messageId, team }) =>
        Option.map(Option.fromNullable(messageId), (entityId) => ({
          organizationId: team.orgId,
          teamId,
          entityId,
        })),
      ),
    });
  },
);

interface CircleTombstonesOptions {
  readonly organizationId: string;
  readonly teamId: string;
}

export const recordCircleTombstones = Effect.fn("circleTimeline.recordCircleTombstones")(
  function* ({ organizationId, teamId }: CircleTombstonesOptions) {
    const db = yield* PrismaService;

    const entries = yield* db.circleStreamEntry.findMany({
      where: { teamId, messageId: { not: null } },
      select: { messageId: true },
    });
    const posts = yield* db.teamMessageBoardPost.findMany({
      where: { teamId },
      select: { id: true },
    });
    const target = (entityId: string) => ({ organizationId, teamId, entityId });

    yield* insertTombstones({
      kind: "message",
      targets: Array.filterMap(entries, ({ messageId }) =>
        Option.map(Option.fromNullable(messageId), target),
      ),
    });
    yield* insertTombstones({
      kind: "conversation",
      targets: Array.map(posts, ({ id }) => target(id)),
    });
  },
);
