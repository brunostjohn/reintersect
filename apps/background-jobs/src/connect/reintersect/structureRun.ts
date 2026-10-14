import type { Prisma } from "@reintersect/database/generatedClient";
import type { OriginActor } from "#connect/actors";
import type { ApplyBase } from "#connect/reintersect/types";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Clock, Effect, Either, Match, Option } from "effect";
import { structuringCtx } from "#circleChat/place/actor";
import { ChatMirrorHooks } from "#connect/messages/types";
import { mirrorAuthor } from "#connect/reintersect/mirror";
import { ensureConnectionSystemActor } from "#connect/systemActor";
import {
  ApplyOutcome,
  ConnectApplyPeerTerminalError,
  ConnectApplyRetryableError,
  ConnectApplyRowTerminalError,
} from "#connect/types";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { CHAT_NOTIFICATION_JOB_OPTIONS } from "#notifications/circleChat/scheduling";

export type StructureRole = "mirror" | "correction";

export const structureRole = ({ sourcePeer, targetPeer, connection }: ApplyBase) => {
  if (sourcePeer.id === connection.hostPeerId) return Option.some<StructureRole>("mirror");
  if (targetPeer.id === connection.hostPeerId) return Option.some<StructureRole>("correction");

  return Option.none<StructureRole>();
};

export const structureSkipped = (reason: string) => ApplyOutcome.skipped({ reason });

export const structureCircle = Effect.fn("connect.structure.circle")(function* ({
  targetPeer,
}: ApplyBase) {
  const db = yield* PrismaService;

  const gone = new ConnectApplyPeerTerminalError({ code: "circle_gone" });
  const team = yield* Effect.transposeMapOption(Option.fromNullable(targetPeer.teamId), (id) =>
    db.team.findUnique({ where: { id }, select: { id: true, orgId: true } }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

  return yield* Option.match(team, {
    onNone: () => Effect.fail(gone),
    onSome: ({ id, orgId }) => Effect.succeed({ teamId: id, orgId }),
  });
});

interface StructureCircle {
  readonly teamId: string;
  readonly orgId: string;
}

export const structureContext = Effect.fn("connect.structure.context")(function* ({
  teamId,
  orgId,
}: StructureCircle) {
  const zero = yield* Effect.serviceOption(ServerZero);

  const ctx = yield* structuringCtx({
    circle: { teamId, organizationId: orgId, kind: "chat" },
    targets: [],
  }).pipe(
    Effect.catchTag("StructuringActorMissingError", () =>
      Effect.fail(new ConnectApplyRowTerminalError({ code: "structure_owner_missing" })),
    ),
  );

  return Option.map(zero, (service) => ({ zero: service, ctx }));
});

const refusalReason = (tag: string) =>
  Match.value(tag).pipe(
    Match.when("NoSuchElementException", () => "structure_target_missing"),
    Match.orElse(() => "structure_refused"),
  );

export const writeStructure = <A, E extends { readonly _tag: string }, R>(
  write: Effect.Effect<A, E, R>,
) =>
  write.pipe(
    Effect.map((value): Either.Either<A, string> => Either.right(value)),
    Effect.catchAll((error) =>
      Effect.succeed<Either.Either<A, string>>(Either.left(refusalReason(error._tag))),
    ),
    Effect.catchAllDefect((defect) =>
      Effect.logWarning("Connect structure write failed", { defect }).pipe(
        Effect.andThen(
          Effect.fail(new ConnectApplyRetryableError({ code: "structure_write_failed" })),
        ),
      ),
    ),
  );

const inPrismaTransaction = <A, E, R>(
  write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap(write),
      ),
    );
  });

export const correctionActor = Effect.fn("connect.structure.correctionActor")(function* (
  base: ApplyBase,
  originActor: Option.Option<OriginActor>,
) {
  return yield* inPrismaTransaction((tx) =>
    Option.match(originActor, {
      onSome: (actor) => mirrorAuthor({ ...base, tx }, actor),
      onNone: () =>
        ensureConnectionSystemActor({
          tx,
          peer: base.sourcePeer,
          originOrgName: base.originOrgName,
        }),
    }),
  );
});

export interface StructureFollowUpOptions {
  readonly teamId: string;
  readonly cardPostIds: ReadonlyArray<string>;
  readonly refreshCards: boolean;
  readonly messageIds: ReadonlyArray<string>;
  readonly firstFiled: ReadonlyArray<{ readonly commentId: string; readonly actorId: string }>;
  readonly statusChanges: ReadonlyArray<{ readonly postId: string; readonly changeId: string }>;
}

export const scheduleStructureFollowUps = Effect.fn("connect.structure.followUps")(
  function* (options: StructureFollowUpOptions) {
    const hooks = yield* Effect.serviceOption(ChatMirrorHooks);
    const schedule = yield* BackgroundJobs;
    const nowMs = yield* Clock.currentTimeMillis;

    const { teamId, cardPostIds, refreshCards, messageIds, firstFiled, statusChanges } = options;
    const scheduling = Option.flatMap(hooks, ({ scheduling: found }) => found);

    yield* Effect.transposeMapOption(scheduling, (service) =>
      Effect.all(
        [
          service
            .advanceCards({
              teamId,
              postIds: cardPostIds,
              activity: { id: createUlid(nowMs), occurredAt: nowMs },
              restartKey: Option.none(),
            })
            .pipe(Effect.when(() => refreshCards && Array.isNonEmptyReadonlyArray(cardPostIds))),
          service.syncMessages(messageIds),
          service.syncPosts(cardPostIds),
          service.bindConversations(cardPostIds),
        ],
        { discard: true },
      ),
    );
    yield* Effect.forEach(
      firstFiled,
      ({ commentId, actorId }) =>
        schedule("create-comment-notifications", {
          payload: { actorId, commentId, mentionedMemberIds: [] },
          idempotencyKey: `connect-filed-${commentId}`,
          ...CHAT_NOTIFICATION_JOB_OPTIONS,
        }),
      { discard: true },
    );
    yield* Effect.forEach(
      statusChanges,
      ({ postId, changeId }) =>
        schedule("notify-conversation-status-change", {
          payload: { teamId, postId, changeId },
          idempotencyKey: changeId,
          ...CHAT_NOTIFICATION_JOB_OPTIONS,
        }),
      { discard: true },
    );
  },
  (effect, { teamId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Failed to schedule connect structure follow-ups",
        context: { teamId },
      }),
    ),
);
