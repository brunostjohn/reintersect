import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { ModelShareReserveSchema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { requireWorkspaceAdmin } from "#mutations/org";

export const ModelPoolAccountArgsSchema = Schema.Struct({ authId: Schema.String });

export const ModelShareArgsSchema = Schema.Struct({
  authId: Schema.String,
  reservePercent: ModelShareReserveSchema,
});

const requirePoolAdmin = (ctx: SessionCtx, message: string) =>
  requireWorkspaceAdmin(ctx).pipe(
    Effect.catchTag("NoSuchElementException", () => new NotAllowedException({ message })),
  );

const workspaceShare = Effect.fn("modelPool.workspaceShare.client")(function* (
  ctx: SessionCtx,
  authId: string,
) {
  const tx = yield* TransactionService;

  const share = yield* tx
    .run(
      builder.workspaceModelShare
        .where("organizationId", "=", ctx.orgId)
        .where("authId", "=", authId)
        .related("auth")
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const auth = yield* Option.fromNullable(share.auth);

  return { share, provider: auth.provider };
});

export const modelPoolClientMutators = {
  removeWorkspaceAccount: defineEffectMutator(
    ModelPoolAccountArgsSchema,
    Effect.fn("modelPool.removeWorkspaceAccount.client")(function* ({ args: { authId }, ctx }) {
      const tx = yield* TransactionService;

      yield* requirePoolAdmin(
        ctx,
        "Only workspace admins and owners can remove a workspace subscription.",
      );

      const account = yield* tx
        .run(
          builder.thirdPartyModelAuth
            .where("id", "=", authId)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.thirdPartyModelAuth.delete({ id: authId });

      return { provider: account.provider };
    }),
  ),
  share: defineEffectMutator(
    ModelShareArgsSchema,
    Effect.fn("modelPool.share.client")(function* ({ args: { authId, reservePercent }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const auth = yield* tx
        .run(
          builder.thirdPartyModelAuth
            .where("id", "=", authId)
            .where("userId", "=", ctx.userId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const existing = yield* tx
        .run(
          builder.workspaceModelShare
            .where("organizationId", "=", ctx.orgId)
            .where("authId", "=", authId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existing, {
        onNone: () =>
          tx.mutate.workspaceModelShare.insert({
            organizationId: ctx.orgId,
            authId,
            sharedByMemberId: ctx.memberId,
            reservePercent,
            createdAt: now,
            updatedAt: now,
          }),
        onSome: (share) =>
          tx.mutate.workspaceModelShare
            .update({ organizationId: ctx.orgId, authId, reservePercent, updatedAt: now })
            .pipe(Effect.when(() => share.reservePercent !== reservePercent)),
      });

      return { provider: auth.provider, reservePercent, created: Option.isNone(existing) };
    }),
  ),
  setReserve: defineEffectMutator(
    ModelShareArgsSchema,
    Effect.fn("modelPool.setReserve.client")(function* ({ args: { authId, reservePercent }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const { share, provider } = yield* workspaceShare(ctx, authId);

      if (share.sharedByMemberId !== ctx.memberId) {
        return yield* new NotAllowedException({
          message: "Only the member who shared this subscription can change how much they keep.",
        });
      }

      const changed = share.reservePercent !== reservePercent;

      yield* tx.mutate.workspaceModelShare
        .update({ organizationId: ctx.orgId, authId, reservePercent, updatedAt: now })
        .pipe(Effect.when(() => changed));

      return { provider, reservePercent, changed };
    }),
  ),
  unshare: defineEffectMutator(
    ModelPoolAccountArgsSchema,
    Effect.fn("modelPool.unshare.client")(function* ({ args: { authId }, ctx }) {
      const tx = yield* TransactionService;

      const { share, provider } = yield* workspaceShare(ctx, authId);
      const by = yield* Effect.if(share.sharedByMemberId === ctx.memberId, {
        onTrue: () => Effect.succeed("sharer" as const),
        onFalse: () =>
          requirePoolAdmin(
            ctx,
            "Only the member who shared this subscription or a workspace admin can stop sharing it.",
          ).pipe(Effect.as("admin" as const)),
      });

      yield* tx.mutate.workspaceModelShare.delete({ organizationId: ctx.orgId, authId });

      return { provider, reservePercent: share.reservePercent, by };
    }),
  ),
};
