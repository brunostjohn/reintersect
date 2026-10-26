import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { isMemberFull } from "#helpers/index";
import { resolveMemberRequest } from "#mutations/activityActs";
import { deleteActivityRequestRecords } from "#mutations/activityRow";

export const PromiseDoneViaSchema = Schema.Literal("button", "activity");

export type PromiseDoneVia = typeof PromiseDoneViaSchema.Type;

export const MarkPromiseDoneArgsSchema = Schema.Struct({
  id: Schema.String,
  via: PromiseDoneViaSchema,
});

export const DropPromiseArgsSchema = Schema.Struct({ id: Schema.String });

export const ReopenPromiseArgsSchema = Schema.Struct({ id: Schema.String });

export type PromiseClosedBy = "reintersect" | "person";

const visiblePromise = (ctx: SessionCtx, id: string) =>
  builder.memberPromise
    .where("id", "=", id)
    .where("organizationId", "=", ctx.orgId)
    .where(({ or, cmp, exists }) =>
      or(
        cmp("ownerMemberId", "=", ctx.memberId),
        exists("counterparts", (counterpart) => counterpart.where("memberId", "=", ctx.memberId)),
      ),
    )
    .one();

const loadVisiblePromise = Effect.fn("promise.loadVisible")(function* (
  ctx: SessionCtx,
  id: string,
) {
  const tx = yield* TransactionService;

  yield* tx.run(isMemberFull(ctx)(builder.member).one()).pipe(Effect.andThen(Option.fromNullable));

  return yield* tx.run(visiblePromise(ctx, id)).pipe(Effect.andThen(Option.fromNullable));
});

interface ClosePromiseOptions {
  readonly ctx: SessionCtx;
  readonly id: string;
  readonly ownerMemberId: string;
  readonly status: "done" | "dropped";
}

const closePromise = Effect.fn("promise.close")(function* ({
  ctx,
  id,
  ownerMemberId,
  status,
}: ClosePromiseOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;

  yield* tx.mutate.memberPromise.update({
    id,
    status,
    statusChangedAt: now,
    statusChangedById: ctx.memberId,
    updatedAt: now,
  });
  yield* resolveMemberRequest({
    actorId: ctx.memberId,
    memberId: ownerMemberId,
    subject: { kind: "promise", id },
    requestIdentity: `promise:${id}`,
    settledBy: "requestResolved",
  });
});

export const promiseClientMutators = {
  markDone: defineEffectMutator(
    MarkPromiseDoneArgsSchema,
    Effect.fn("promise.markDone.client")(function* ({ args: { id }, ctx }) {
      const promise = yield* loadVisiblePromise(ctx, id);

      if (promise.status !== "open") {
        return { changed: false, source: promise.source, ownerMemberId: promise.ownerMemberId };
      }

      yield* closePromise({ ctx, id, ownerMemberId: promise.ownerMemberId, status: "done" });

      return { changed: true, source: promise.source, ownerMemberId: promise.ownerMemberId };
    }),
  ),
  drop: defineEffectMutator(
    DropPromiseArgsSchema,
    Effect.fn("promise.drop.client")(function* ({ args: { id }, ctx }) {
      const promise = yield* loadVisiblePromise(ctx, id);

      if (promise.ownerMemberId !== ctx.memberId) {
        return yield* new NotAllowedException({
          message: "Only the person who made a promise can drop it",
        });
      }

      if (promise.status !== "open") return { changed: false };

      yield* closePromise({ ctx, id, ownerMemberId: promise.ownerMemberId, status: "dropped" });

      return { changed: true };
    }),
  ),
  reopen: defineEffectMutator(
    ReopenPromiseArgsSchema,
    Effect.fn("promise.reopen.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const promise = yield* loadVisiblePromise(ctx, id);
      const closedBy: PromiseClosedBy =
        promise.statusChangedById === CIRCLE_AGENT_ACTOR_ID ? "reintersect" : "person";

      if (promise.status !== "done" && promise.status !== "dropped") {
        return { changed: false, source: promise.source, closedBy };
      }

      if (
        promise.status === "dropped" &&
        closedBy === "person" &&
        promise.ownerMemberId !== ctx.memberId
      ) {
        return yield* new NotAllowedException({
          message: "Only the person who made a promise can bring it back after dropping it",
        });
      }

      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.memberPromise.update({
        id,
        status: "open",
        statusChangedAt: null,
        statusChangedById: null,
        closedEvidenceSource: null,
        closedEvidenceMessageId: null,
        closedKind: null,
        dueNotifiedAt: null,
        overdueNotifiedAt: null,
        updatedAt: now,
      });
      yield* deleteActivityRequestRecords(promise.ownerMemberId, [`promise:${id}`]);

      return { changed: true, source: promise.source, closedBy };
    }),
  ),
};
