import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NoActionsOnYourselfException, NotAllowedException } from "#effect/errors";
import { isActive } from "#helpers/index";
import { resolveAppendPosition, resolveBetweenPosition } from "#mutations/position";

export const PERSON_PIN_LIMIT = 7;

export const PersonPinArgsSchema = Schema.Struct({ personId: Cuid2Schema });

export const PinPersonArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  personId: Cuid2Schema,
  position: Schema.String,
});

export const MovePinnedPersonArgsSchema = Schema.Struct({
  method: Schema.optional(Schema.Literal("drag", "menu")),
  personId: Cuid2Schema,
  position: Schema.String,
  beforePersonId: Schema.NullOr(Cuid2Schema),
  afterPersonId: Schema.NullOr(Cuid2Schema),
});

const ownPin = (memberId: string, personId: string) =>
  builder.memberPersonPin
    .where("memberId", "=", memberId)
    .where("pinnedMemberId", "=", personId)
    .one();

export const activePersonPins = (ctx: SessionCtx) =>
  builder.memberPersonPin
    .where("memberId", "=", ctx.memberId)
    .whereExists("pinnedMember", (member) =>
      isActive(member).where("organizationId", "=", ctx.orgId),
    )
    .orderBy("position", "asc")
    .orderBy("id", "asc");

const requirePinnablePerson = Effect.fn("personPin.requirePinnablePerson")(function* (
  ctx: SessionCtx,
  personId: string,
) {
  const tx = yield* TransactionService;

  yield* Effect.fail(new NoActionsOnYourselfException({ message: "You can't pin yourself." })).pipe(
    Effect.when(() => personId === ctx.memberId),
  );

  yield* tx
    .run(
      isActive(
        builder.member.where("id", "=", personId).where("organizationId", "=", ctx.orgId),
      ).one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new NotAllowedException({ message: "That person isn't in this workspace." })),
      ),
    );
});

export const personPinClientMutators = {
  pin: defineEffectMutator(
    PinPersonArgsSchema,
    Effect.fn("personPin.pin.client")(function* ({ args: { id, personId, position }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(ownPin(ctx.memberId, personId));

      if (existing !== undefined) return;

      yield* requirePinnablePerson(ctx, personId);

      const pinned = yield* tx.run(activePersonPins(ctx));

      yield* Effect.fail(
        new NotAllowedException({ message: "Unpin someone to pin another person." }),
      ).pipe(Effect.when(() => pinned.length >= PERSON_PIN_LIMIT));

      const lastPosition = pipe(
        Array.last(pinned),
        Option.map((pin) => pin.position),
        Option.getOrNull,
      );

      yield* tx.mutate.memberPersonPin.insert({
        id,
        memberId: ctx.memberId,
        pinnedMemberId: personId,
        position: resolveAppendPosition(lastPosition, position),
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),
  unpin: defineEffectMutator(
    PersonPinArgsSchema,
    Effect.fn("personPin.unpin.client")(function* ({ args: { personId }, ctx }) {
      const tx = yield* TransactionService;

      const existing = yield* tx
        .run(ownPin(ctx.memberId, personId))
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(existing, ({ id }) =>
        tx.mutate.memberPersonPin.delete({ id }),
      );
    }),
  ),
  move: defineEffectMutator(
    MovePinnedPersonArgsSchema,
    Effect.fn("personPin.move.client")(function* ({
      args: { personId, position, beforePersonId, afterPersonId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const pin = yield* tx.run(ownPin(ctx.memberId, personId));

      if (pin === undefined) return;

      const neighbourPosition = Effect.fn("personPin.neighbourPosition")(function* (
        neighbourId: string | null,
      ) {
        if (neighbourId === null) return null;

        const neighbour = yield* tx.run(ownPin(ctx.memberId, neighbourId));

        return neighbour?.position ?? null;
      });

      const before = yield* neighbourPosition(beforePersonId);
      const after = yield* neighbourPosition(afterPersonId);

      yield* tx.mutate.memberPersonPin.update({
        id: pin.id,
        position: resolveBetweenPosition(before, after, position),
        updatedAt: now,
      });
    }),
  ),
};
