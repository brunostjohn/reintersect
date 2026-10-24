import { AnalyticsService, refreshWorkspacePoolStatus } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  ModelPoolAccountArgsSchema,
  ModelShareArgsSchema,
  modelPoolClientMutators,
} from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const modelPoolServerMutators = {
  removeWorkspaceAccount: defineServerEffectMutator(
    ModelPoolAccountArgsSchema,
    Effect.fn("modelPool.removeWorkspaceAccount.server")(function* ({ args: { authId }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { provider } = yield* modelPoolClientMutators.removeWorkspaceAccount.effect({
        args: { authId },
        ctx,
      });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("workspace_model_account_removed", {
          model_provider: provider,
        }),
        refreshWorkspacePoolStatus(ctx.orgId),
      );
    }),
  ),
  share: defineServerEffectMutator(
    ModelShareArgsSchema,
    Effect.fn("modelPool.share.server")(function* ({ args: { authId, reservePercent }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { provider, created } = yield* modelPoolClientMutators.share.effect({
        args: { authId, reservePercent },
        ctx,
      });

      yield* analytics
        .sessionFromCtx(ctx)
        .capture("workspace_model_account_shared", {
          model_provider: provider,
          reserve_percent: reservePercent,
        })
        .pipe(
          defer,
          Effect.when(() => created),
        );
      yield* defer(refreshWorkspacePoolStatus(ctx.orgId));
    }),
  ),
  setReserve: defineServerEffectMutator(
    ModelShareArgsSchema,
    Effect.fn("modelPool.setReserve.server")(function* ({ args, ctx }) {
      const { changed } = yield* modelPoolClientMutators.setReserve.effect({ args, ctx });

      yield* refreshWorkspacePoolStatus(ctx.orgId).pipe(
        defer,
        Effect.when(() => changed),
      );
    }),
  ),
  unshare: defineServerEffectMutator(
    ModelPoolAccountArgsSchema,
    Effect.fn("modelPool.unshare.server")(function* ({ args: { authId }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { provider, by } = yield* modelPoolClientMutators.unshare.effect({
        args: { authId },
        ctx,
      });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("workspace_model_account_unshared", {
          model_provider: provider,
          by,
        }),
        refreshWorkspacePoolStatus(ctx.orgId),
      );
    }),
  ),
};
