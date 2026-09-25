import type { SessionCtx } from "@reintersect/zero/helpers";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { Cuid2Schema, NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  APP_STREAM_MARK_SEEN_MAX_STREAMS,
  AppStreamAvatarToolkitSlugSchema,
  AppStreamAvatarUrlSchema,
  AppStreamNameSchema,
  appStreamClientMutators,
} from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { schedulePushNotificationDismissals } from "#mutations/server/notifications";
import { defineServerEffectMutator } from "#zero/effect/server";

interface AfterAppStreamRevokedOptions {
  ctx: SessionCtx;
  stream: { readonly id: string; readonly teamId: string };
}

const afterAppStreamRevoked = Effect.fn("appStream.afterRevoked.server")(function* ({
  ctx,
  stream,
}: AfterAppStreamRevokedOptions) {
  const analytics = yield* AnalyticsService;
  const schedule = yield* BackgroundJobs;

  const session = analytics.sessionFromCtx(ctx, { circleId: stream.teamId });

  yield* defer(
    session.capture("app_stream_revoked", { stream_id: stream.id }),
    schedule("remove-notifications", {
      payload: { deleteKey: NotificationKeys.appStream(stream.id) },
      idempotencyKey: stream.id,
    }),
  );
});

export const appStreamServerMutators = {
  update: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      name: Schema.optional(AppStreamNameSchema),
      avatarUrl: Schema.optional(Schema.NullOr(AppStreamAvatarUrlSchema)),
      avatarToolkitSlug: Schema.optional(Schema.NullOr(AppStreamAvatarToolkitSlugSchema)),
      clearAvatarKey: Schema.optional(Schema.Boolean),
    }),
    Effect.fn("appStream.update.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const { teamId, changed } = yield* appStreamClientMutators.update.effect({ args, ctx });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* Effect.forEach(
        changed,
        (setting) => defer(session.capture("app_stream_updated", { stream_id: args.id, setting })),
        { discard: true },
      );
    }),
  ),
  setDelivery: defineServerEffectMutator(
    Schema.Struct({ id: Schema.String, delivery: Schema.Literal("digest", "instant") }),
    Effect.fn("appStream.setDelivery.server")(function* ({ args: { id, delivery }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { teamId, changed } = yield* appStreamClientMutators.setDelivery.effect({
        args: { id, delivery },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* session
        .capture("app_stream_updated", { stream_id: id, setting: "delivery", delivery })
        .pipe(
          defer,
          Effect.when(() => changed),
        );
    }),
  ),
  revoke: defineServerEffectMutator(
    Schema.Struct({ id: Schema.String }),
    Effect.fn("appStream.revoke.server")(function* ({ args: { id }, ctx }) {
      const { teamId, revoked } = yield* appStreamClientMutators.revoke.effect({
        args: { id },
        ctx,
      });

      yield* afterAppStreamRevoked({ ctx, stream: { id, teamId } }).pipe(
        Effect.when(() => revoked),
      );
    }),
  ),
  subscribe: defineServerEffectMutator(
    Schema.Struct({ appStreamId: Schema.String, id: Cuid2Schema }),
    Effect.fn("appStream.subscribe.server")(function* ({ args: { appStreamId, id }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { teamId, wasSubscribed } = yield* appStreamClientMutators.subscribe.effect({
        args: { appStreamId, id },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* session
        .capture("app_stream_subscription_changed", { stream_id: appStreamId, subscribed: true })
        .pipe(
          defer,
          Effect.when(() => !wasSubscribed),
        );
    }),
  ),
  unsubscribe: defineServerEffectMutator(
    Schema.Struct({ appStreamId: Schema.String, id: Cuid2Schema }),
    Effect.fn("appStream.unsubscribe.server")(function* ({ args: { appStreamId, id }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { teamId, wasSubscribed, dismissedIds } =
        yield* appStreamClientMutators.unsubscribe.effect({ args: { appStreamId, id }, ctx });

      yield* schedulePushNotificationDismissals({ ids: dismissedIds, userId: ctx.userId });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* session
        .capture("app_stream_subscription_changed", { stream_id: appStreamId, subscribed: false })
        .pipe(
          defer,
          Effect.when(() => wasSubscribed),
        );
    }),
  ),
  markSeen: defineServerEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
      streams: Schema.Array(Schema.Struct({ appStreamId: Schema.String, id: Cuid2Schema })).pipe(
        Schema.minItems(1),
        Schema.maxItems(APP_STREAM_MARK_SEEN_MAX_STREAMS),
      ),
      throughActivityAt: Schema.Int,
    }),
    Effect.fn("appStream.markSeen.server")(function* ({ args, ctx }) {
      const ids = yield* appStreamClientMutators.markSeen.effect({ args, ctx });

      yield* schedulePushNotificationDismissals({ ids, userId: ctx.userId });
    }),
  ),
};
