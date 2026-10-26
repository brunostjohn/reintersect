import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  freshMemberActivityState,
  lookAtHome,
  type MemberActivityStateFields,
  markHomeCaughtUp,
} from "@reintersect/effect/schema";
import { Clock, Data, Effect, Equal, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

export const HomeLookedAtArgsSchema = Schema.Struct({});

export const HomeCaughtUpArgsSchema = Schema.Struct({});

export const BriefFeedbackArgsSchema = Schema.Struct({
  id: Schema.String,
  useful: Schema.Boolean,
});

interface MemberActivityStateRow {
  readonly lastActiveAt: number;
  readonly awayStartedAt?: number | null | undefined;
  readonly awayEndedAt?: number | null | undefined;
  readonly homeLookedAt?: number | null | undefined;
  readonly homeSinceAt?: number | null | undefined;
  readonly homeVisitStartedAt?: number | null | undefined;
  readonly caughtUpAt?: number | null | undefined;
}

const stateFields = (row: MemberActivityStateRow): MemberActivityStateFields => ({
  lastActiveAt: row.lastActiveAt,
  awayStartedAt: row.awayStartedAt ?? null,
  awayEndedAt: row.awayEndedAt ?? null,
  homeLookedAt: row.homeLookedAt ?? null,
  homeSinceAt: row.homeSinceAt ?? null,
  homeVisitStartedAt: row.homeVisitStartedAt ?? null,
  caughtUpAt: row.caughtUpAt ?? null,
});

export const loadMemberActivityState = Effect.fn("home.loadState")(function* (ctx: SessionCtx) {
  const tx = yield* TransactionService;

  const row = yield* tx.run(builder.memberActivityState.where("memberId", "=", ctx.memberId).one());

  return Option.map(Option.fromNullable(row), stateFields);
});

interface WriteMemberActivityStateOptions {
  readonly ctx: SessionCtx;
  readonly fields: MemberActivityStateFields;
  readonly exists: boolean;
}

export const writeMemberActivityState = Effect.fn("home.writeState")(function* ({
  ctx,
  fields,
  exists,
}: WriteMemberActivityStateOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;

  yield* exists
    ? tx.mutate.memberActivityState.update({ memberId: ctx.memberId, ...fields, updatedAt: now })
    : tx.mutate.memberActivityState.insert({
        memberId: ctx.memberId,
        ...fields,
        createdAt: now,
        updatedAt: now,
      });
});

export const homeClientMutators = {
  lookedAt: defineEffectMutator(
    HomeLookedAtArgsSchema,
    Effect.fn("home.lookedAt.client")(function* ({ ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const current = yield* loadMemberActivityState(ctx);
      const fields = lookAtHome(
        Option.getOrElse(current, () => freshMemberActivityState(now)),
        now,
      );

      yield* writeMemberActivityState({ ctx, fields, exists: Option.isSome(current) }).pipe(
        Effect.unless(() =>
          Option.exists(current, (state) => Equal.equals(Data.struct(state), Data.struct(fields))),
        ),
      );
    }),
  ),
  markCaughtUp: defineEffectMutator(
    HomeCaughtUpArgsSchema,
    Effect.fn("home.markCaughtUp.client")(function* ({ ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const current = yield* loadMemberActivityState(ctx);

      yield* writeMemberActivityState({
        ctx,
        fields: markHomeCaughtUp(
          Option.getOrElse(current, () => freshMemberActivityState(now)),
          now,
        ),
        exists: Option.isSome(current),
      });
    }),
  ),
};

export const briefClientMutators = {
  feedback: defineEffectMutator(
    BriefFeedbackArgsSchema,
    Effect.fn("brief.feedback.client")(function* ({ args: { id, useful }, ctx }) {
      const tx = yield* TransactionService;

      const now = yield* Clock.currentTimeMillis;
      yield* tx
        .run(builder.memberBrief.where("id", "=", id).where("memberId", "=", ctx.memberId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberBrief.update({ id, useful, feedbackAt: now, updatedAt: now });
    }),
  ),
};
