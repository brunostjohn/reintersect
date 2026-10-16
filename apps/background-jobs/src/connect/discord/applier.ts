import type { PrismaService } from "@reintersect/database";
import type { DiscordError } from "@reintersect/effect/errors";
import type { ApplyDeliveryError, ConnectApplier } from "#connect/types";
import { FetchHttpClient, type HttpClient } from "@effect/platform";
import {
  type AgentEnvironmentEncryption,
  type AnalyticsService,
  classifyDiscordDeliveryFailure,
  DiscordConnect,
  LinkFetcher,
} from "@reintersect/effect/services";
import { Effect, Layer, Match } from "effect";
import { prismaApplyFailures } from "#connect/apply";
import { applyDiscordDelivery } from "#connect/discord/deliverDiscord";
import { DISCORD_THREAD_LOCKED_CODE } from "#connect/discord/types";
import {
  ApplyOutcome,
  ConnectApplyPeerTerminalError,
  ConnectApplyRateLimitedError,
  ConnectApplyRetryableError,
  ConnectApplyRowTerminalError,
} from "#connect/types";

const threadLocked = () =>
  Effect.succeed(ApplyOutcome.skipped({ reason: DISCORD_THREAD_LOCKED_CODE }));

const settleDiscordFailure = (error: DiscordError) =>
  Match.value(classifyDiscordDeliveryFailure(error)).pipe(
    Match.withReturnType<Effect.Effect<ApplyOutcome, ApplyDeliveryError>>(),
    Match.discriminatorsExhaustive("kind")({
      rateLimited: ({ retryAfterMs }) =>
        Effect.fail(new ConnectApplyRateLimitedError({ retryAfterMs })),
      peerTerminal: ({ code }) => Effect.fail(new ConnectApplyPeerTerminalError({ code })),
      rowTerminal: ({ code }) =>
        Effect.if(code === DISCORD_THREAD_LOCKED_CODE, {
          onTrue: threadLocked,
          onFalse: () => Effect.fail(new ConnectApplyRowTerminalError({ code })),
        }),
      retryable: ({ code }) => Effect.fail(new ConnectApplyRetryableError({ code })),
      done: ({ code }) => Effect.succeed(ApplyOutcome.skipped({ reason: code })),
    }),
  );

export class DiscordApplier extends Effect.Service<DiscordApplier>()(
  "@reintersect/background-jobs/connect/DiscordApplier",
  {
    dependencies: [
      DiscordConnect.Default,
      LinkFetcher.Default.pipe(Layer.provideMerge(FetchHttpClient.layer)),
    ],
    effect: Effect.gen(function* () {
      const context = yield* Effect.context<
        | PrismaService
        | DiscordConnect
        | AgentEnvironmentEncryption
        | AnalyticsService
        | HttpClient.HttpClient
        | LinkFetcher
      >();

      const apply: ConnectApplier["apply"] = (options) =>
        applyDiscordDelivery(options).pipe(
          Effect.catchTags({
            ...prismaApplyFailures,
            DiscordNotConfiguredError: settleDiscordFailure,
            DiscordRequestError: settleDiscordFailure,
            DiscordThreadLockedError: threadLocked,
          }),
          Effect.provide(context),
        );

      return { apply } satisfies ConnectApplier;
    }),
  },
) {}
