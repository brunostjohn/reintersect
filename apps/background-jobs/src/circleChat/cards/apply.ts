import type { CardUpdate, MachinePhaseChange } from "@reintersect/zero/mutations";
import type { CircleScope, StructuringMessage } from "#circleChat/types";
import { PrismaService } from "@reintersect/database";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Effect, Option } from "effect";
import { withAppCardEvents } from "#apps/events/structureHooks";
import { CARD_READ_BACK_SELECT } from "#circleChat/cards/readBack";
import { structuringCtx } from "#circleChat/place/actor";
import { scheduleStatusChangeNotifications } from "#notifications/circleChat/scheduling";

export interface ApplyCardChangesOptions {
  readonly circle: CircleScope;
  readonly requestKey: string;
  readonly authors: ReadonlyArray<StructuringMessage>;
  readonly cardUpdates: ReadonlyArray<CardUpdate>;
  readonly phaseChange: Option.Option<MachinePhaseChange>;
}

export const applyCardChanges = Effect.fn("circleChat.cards.apply")(function* ({
  circle,
  requestKey,
  authors,
  cardUpdates,
  phaseChange,
}: ApplyCardChangesOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;

  const ctx = yield* structuringCtx({ circle, targets: authors });

  yield* zero
    .runMutator(circleChatSystemMutators.applyStructuring, {
      args: {
        teamId: circle.teamId,
        requestKey,
        newConversations: [],
        placements: [],
        cardUpdates,
        phaseChanges: Option.toArray(phaseChange),
      },
      ctx,
    })
    .pipe(
      withAppCardEvents({
        teamId: circle.teamId,
        organizationId: circle.organizationId,
        postIds: [
          ...Array.map(cardUpdates, ({ postId }) => postId),
          ...Option.toArray(Option.map(phaseChange, ({ postId }) => postId)),
        ],
      }),
    );

  const recorded = yield* Effect.transposeMapOption(phaseChange, ({ changeId }) =>
    db.conversationStatusChange
      .findUnique({ where: { id: changeId }, select: { id: true } })
      .pipe(Effect.map((row) => row !== null)),
  );
  const phaseChanged = Option.getOrElse(recorded, () => false);

  yield* Effect.transposeMapOption(
    Option.filter(phaseChange, () => phaseChanged),
    ({ postId, changeId }) =>
      scheduleStatusChangeNotifications({ teamId: circle.teamId, postId, changeId }),
  );

  return { ctx, phaseChanged };
});

export const readCardAfterRefresh = Effect.fn("circleChat.cards.readBack")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  return yield* db.conversationCard
    .findUnique({ where: { id: postId }, select: CARD_READ_BACK_SELECT })
    .pipe(Effect.map(Option.fromNullable));
});
