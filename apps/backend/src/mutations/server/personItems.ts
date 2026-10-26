import { settlePersonPromiseNudges } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  conversationClientMutators,
  personPromiseClientMutators,
  ResolveExternalWaitArgsSchema,
  ResolvePersonPromiseArgsSchema,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { scheduleCircleChatStructuring } from "#circleChat/scheduling";
import { deferConversationStatusEvent } from "#circleChat/statusEvents";
import { defineServerEffectMutator } from "#zero/effect/server";

export const conversationServerMutators = {
  resolveExternalWait: defineServerEffectMutator(
    ResolveExternalWaitArgsSchema,
    Effect.fn("conversation.resolveExternalWait.server")(function* ({
      args: { id, resolution, ...restArgs },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const { changed, teamId } = yield* conversationClientMutators.resolveExternalWait.effect({
        args: { id, resolution, ...restArgs },
        ctx,
      });
      const wait = yield* tx
        .run(builder.conversationExternalWait.where("id", "=", id).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const atMs = yield* Clock.currentTimeMillis;

      yield* analytics
        .sessionFromCtx(ctx, { circleId: teamId })
        .capture("external_wait_resolved", { mechanism: "manual", target: "wait" })
        .pipe(
          defer,
          Effect.when(() => changed && resolution === "manual"),
        );
      yield* deferConversationStatusEvent({
        teamId,
        postId: wait.postId,
        event: { _tag: "ExternalWaits" },
        atMs,
      }).pipe(Effect.when(() => changed));
      yield* scheduleCircleChatStructuring({
        teamId,
        unfiledMessageIds: [],
        conversationIds: [wait.postId],
      }).pipe(
        defer,
        Effect.when(() => changed),
      );
    }),
  ),
};

export const personPromiseServerMutators = {
  resolve: defineServerEffectMutator(
    ResolvePersonPromiseArgsSchema,
    Effect.fn("personPromise.resolve.server")(function* ({
      args: { id, resolution, ...restArgs },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const { changed, teamId } = yield* personPromiseClientMutators.resolve.effect({
        args: { id, resolution, ...restArgs },
        ctx,
      });
      const promise = yield* tx
        .run(builder.personPromise.where("id", "=", id).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* analytics
        .sessionFromCtx(ctx, { circleId: teamId ?? undefined })
        .capture("external_wait_resolved", { mechanism: "manual", target: "promise" })
        .pipe(
          defer,
          Effect.when(() => changed && resolution === "manual"),
        );
      yield* settlePersonPromiseNudges([
        { id, callId: promise.callId, postId: promise.postId },
      ]).pipe(
        defer,
        Effect.when(() => changed),
      );
    }),
  ),
};
