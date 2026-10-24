import type { KeyValueStore } from "@effect/platform";
import type {
  RedisClientService,
  UserModelCredentialsProvider,
} from "@reintersect/effect/services";
import type { WarmupFailureReason, WarmupSendOptions, WarmupSendResult } from "./types";
import { generateText } from "@reintersect/effect/ai";
import { CredentialOwner } from "@reintersect/effect/services";
import { Clock, Context, Duration, Effect, Layer, Option } from "effect";
import { subscriptionAdapter } from "#ai/subscription/adapter";
import { generationFailure } from "./failure";
import { WarmupSendFailed } from "./types";

const WARMUP_PROMPT = "Reply with OK.";

const WARMUP_MAX_OUTPUT_TOKENS = 16;

const WARMUP_SEND_TIMEOUT = Duration.seconds(60);

const failWith = (reason: WarmupFailureReason) =>
  Effect.fail(new WarmupSendFailed({ reason, status: Option.none() }));

export class WarmupSender extends Context.Tag("@reintersect/background-jobs/WarmupSender")<
  WarmupSender,
  {
    readonly send: (
      options: WarmupSendOptions,
    ) => Effect.Effect<WarmupSendResult, WarmupSendFailed>;
  }
>() {}

const sendWarmup = Effect.fn("modelWarmup.send")(
  function* ({ userId, provider, accountId, model, reasoningEffort }: WarmupSendOptions) {
    yield* Effect.annotateCurrentSpan({
      "model_warmup.provider": provider,
      "model_warmup.model_id": model.id,
    });

    const settings = yield* subscriptionAdapter({
      accountId: Option.some(accountId),
      instructions: undefined,
      model,
      modelProvider: provider,
      owner: CredentialOwner.User({ userId }),
      reasoningEffort,
    });

    const sentAt = yield* Clock.currentTimeMillis;
    const result = yield* generateText({
      ...settings,
      maxOutputTokens: WARMUP_MAX_OUTPUT_TOKENS,
      maxRetries: 0,
      prompt: WARMUP_PROMPT,
      telemetry: { isEnabled: false },
    }).pipe(Effect.timeout(WARMUP_SEND_TIMEOUT));

    return { sentAt, headers: new Headers(result.response.headers) };
  },
  (effect, { provider }) =>
    effect.pipe(
      Effect.catchTags({
        NoSuchElementException: () => failWith("credentials_missing"),
        LocalModelCredentialsUnreadableError: () => failWith("credentials_missing"),
        LocalModelCredentialsStaleError: () => failWith("credentials_rejected"),
        UserModelCredentialsAdapterError: () => failWith("unavailable"),
        UserModelCredentialsProviderError: () => failWith("unavailable"),
        TimeoutException: () => failWith("timeout"),
        AiGenerationError: ({ cause }) =>
          Effect.flatMap(Clock.currentTimeMillis, (now) =>
            Effect.fail(generationFailure({ cause, provider, now })),
          ),
      }),
      Effect.tapError(({ reason, status }) =>
        Effect.annotateCurrentSpan({
          "model_warmup.failure_reason": reason,
          "model_warmup.failure_status": Option.getOrUndefined(status),
        }),
      ),
    ),
);

export const WarmupSenderLive = Layer.effect(
  WarmupSender,
  Effect.gen(function* () {
    const context = yield* Effect.context<
      UserModelCredentialsProvider | RedisClientService | KeyValueStore.KeyValueStore
    >();

    return {
      send: (options: WarmupSendOptions) => sendWarmup(options).pipe(Effect.provide(context)),
    };
  }),
);
