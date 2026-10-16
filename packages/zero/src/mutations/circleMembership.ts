import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Context, Duration, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { isActiveTeamMemberBySession, type SessionCtx } from "#helpers/index";
import { resolveAppendPosition, resolveBetweenPosition } from "#mutations/position";

export const CIRCLE_PIN_LIMIT = 7;
export const CIRCLE_VISIT_THROTTLE = Duration.minutes(15);

export const CircleJoinSourceSchema = Schema.Literal("message", "reaction", "explicit");
export type CircleJoinSource = typeof CircleJoinSourceSchema.Type;

export interface CircleJoinEntry {
  readonly teamId: string;
  readonly teamMemberId: string;
  readonly source: CircleJoinSource;
}

export class CircleJoinLog extends Context.Tag("@reintersect/zero/CircleJoinLog")<
  CircleJoinLog,
  { readonly joined: (entry: CircleJoinEntry) => Effect.Effect<void> }
>() {}

export const CircleTeamArgsSchema = Schema.Struct({ teamId: Schema.String });

export const PinCircleArgsSchema = Schema.Struct({
  teamId: Schema.String,
  position: Schema.String,
});

export const MovePinnedCircleArgsSchema = Schema.Struct({
  method: Schema.optional(Schema.Literal("drag", "menu")),
  teamId: Schema.String,
  position: Schema.String,
  beforeTeamId: Schema.NullOr(Schema.String),
  afterTeamId: Schema.NullOr(Schema.String),
});

interface SessionMembershipOptions {
  readonly teamId: string;
  readonly ctx: SessionCtx;
}

const sessionMembershipQuery = ({ teamId, ctx }: SessionMembershipOptions) =>
  isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", teamId).one();

const requireSessionMembership = Effect.fn("circleMembership.requireSessionMembership")(function* (
  options: SessionMembershipOptions,
) {
  const tx = yield* TransactionService;

  return yield* tx.run(sessionMembershipQuery(options)).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new NotAllowedException({ message: "You aren't in that circle." })),
    ),
  );
});

interface JoinCircleOptions extends SessionMembershipOptions {
  readonly source: CircleJoinSource;
}

export const joinCircle = Effect.fn("circleMembership.joinCircle")(function* ({
  teamId,
  ctx,
  source,
}: JoinCircleOptions) {
  const tx = yield* TransactionService;
  const log = yield* Effect.serviceOption(CircleJoinLog);

  const membership = yield* tx.run(sessionMembershipQuery({ teamId, ctx }));

  if (membership === undefined || membership.joinedAt != null) return false;

  const now = yield* Clock.currentTimeMillis;

  yield* tx.mutate.teamMember.update({ id: membership.id, joinedAt: now, updatedAt: now });
  yield* Effect.transposeMapOption(log, (writer) =>
    writer.joined({ teamId, teamMemberId: membership.id, source }),
  );

  return true;
});

const pinnedMemberships = (memberId: string, external: boolean) =>
  builder.teamMember
    .where("memberId", "=", memberId)
    .where("disabled", "=", false)
    .where("pinPosition", "IS NOT", null)
    .whereExists("team", (team) => team.where("external", "=", external))
    .orderBy("pinPosition", "asc");

export const circleMembershipClientMutators = {
  pin: defineEffectMutator(
    PinCircleArgsSchema,
    Effect.fn("circleMembership.pin.client")(function* ({ args: { teamId, position }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const membership = yield* requireSessionMembership({ teamId, ctx });

      if (membership.pinPosition != null) return;

      const circle = yield* tx
        .run(builder.team.where("id", "=", teamId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const pinned = yield* tx.run(pinnedMemberships(ctx.memberId, circle.external));

      yield* Effect.fail(
        new NotAllowedException({ message: "Unpin a circle to pin another." }),
      ).pipe(Effect.when(() => pinned.length >= CIRCLE_PIN_LIMIT));

      const lastPosition = pipe(
        Array.last(pinned),
        Option.flatMapNullable(({ pinPosition }) => pinPosition),
        Option.getOrNull,
      );

      yield* tx.mutate.teamMember.update({
        id: membership.id,
        pinPosition: resolveAppendPosition(lastPosition, position),
        updatedAt: now,
      });
    }),
  ),
  unpin: defineEffectMutator(
    CircleTeamArgsSchema,
    Effect.fn("circleMembership.unpin.client")(function* ({ args: { teamId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const membership = yield* tx.run(sessionMembershipQuery({ teamId, ctx }));

      if (membership?.pinPosition == null) return;

      yield* tx.mutate.teamMember.update({ id: membership.id, pinPosition: null, updatedAt: now });
    }),
  ),
  movePin: defineEffectMutator(
    MovePinnedCircleArgsSchema,
    Effect.fn("circleMembership.movePin.client")(function* ({
      args: { teamId, position, beforeTeamId, afterTeamId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const membership = yield* tx.run(sessionMembershipQuery({ teamId, ctx }));

      if (membership?.pinPosition == null) return;

      const circle = yield* tx
        .run(builder.team.where("id", "=", teamId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const neighbourPosition = Effect.fn("circleMembership.neighbourPosition")(function* (
        neighbourTeamId: string | null,
      ) {
        if (neighbourTeamId === null) return null;

        const neighbour = yield* tx.run(
          sessionMembershipQuery({ teamId: neighbourTeamId, ctx }).whereExists("team", (team) =>
            team.where("external", "=", circle.external),
          ),
        );

        return neighbour?.pinPosition ?? null;
      });

      const before = yield* neighbourPosition(beforeTeamId);
      const after = yield* neighbourPosition(afterTeamId);

      yield* tx.mutate.teamMember.update({
        id: membership.id,
        pinPosition: resolveBetweenPosition(before, after, position),
        updatedAt: now,
      });
    }),
  ),
  join: defineEffectMutator(
    CircleTeamArgsSchema,
    Effect.fn("circleMembership.join.client")(function* ({ args: { teamId }, ctx }) {
      yield* requireSessionMembership({ teamId, ctx });
      yield* joinCircle({ teamId, ctx, source: "explicit" });
    }),
  ),
  markVisited: defineEffectMutator(
    CircleTeamArgsSchema,
    Effect.fn("circleMembership.markVisited.client")(function* ({ args: { teamId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const membership = yield* tx.run(sessionMembershipQuery({ teamId, ctx }));

      if (membership === undefined) return;
      if (
        membership.lastVisitedAt != null &&
        now - membership.lastVisitedAt < Duration.toMillis(CIRCLE_VISIT_THROTTLE)
      ) {
        return;
      }

      yield* tx.mutate.teamMember.update({ id: membership.id, lastVisitedAt: now });
    }),
  ),
};
