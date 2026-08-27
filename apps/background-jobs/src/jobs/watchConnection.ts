import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Composio, RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Fiber, Option, Schedule, Schema } from "effect";
import { resolveClientToolCall } from "#ai/resolveClientToolCall";
import { createJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { GenerationScheduler } from "#services/generationScheduling";

const POLL_INTERVAL = Duration.seconds(30);
const WATCH_BUDGET = Duration.minutes(15);
const WATCH_CONCURRENCY = 100;

const TERMINAL_STATUSES = ["FAILED", "EXPIRED", "INACTIVE", "REVOKED"];

interface WatchOptions {
  readonly memberId: string;
  readonly chatId: string;
  readonly messageId: string;
  readonly toolCallId: string;
  readonly connectedAccountId: string;
  readonly toolkitSlug: string;
}

type ConnectionOutcome =
  | { readonly outcome: "connected" }
  | { readonly outcome: "failed"; readonly reason: string };

const resolveAndResume = Effect.fn("jobs.watchConnection.resolveAndResume")(function* ({
  memberId,
  chatId,
  messageId,
  toolCallId,
  toolkitSlug,
  ...result
}: WatchOptions & ConnectionOutcome) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;
  const { scheduleGeneration } = yield* GenerationScheduler;

  const conversation = yield* db.memberAgentConversation
    .findUnique({ where: { id: chatId } })
    .pipe(Effect.map(Option.fromNullable));

  const model = Option.flatMap(conversation, ({ modelProvider, modelId, reasoningEffort }) =>
    Option.all({
      modelProvider: Option.fromNullable(modelProvider),
      modelId: Option.fromNullable(modelId),
    }).pipe(Option.map((selection) => ({ ...selection, reasoningEffort }))),
  );

  if (Option.isNone(model)) {
    return yield* Effect.logError(
      "Cannot resume a conversation whose model selection is missing; leaving the connection prompt pending",
      { chatId, toolCallId },
    );
  }

  const mutex = redis.synchronizedMutex(chatId);

  const locked = yield* mutex.unsafeLock.pipe(
    Effect.as(true),
    Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
  );

  if (!locked) {
    return yield* Effect.logInfo(
      "A generation already holds this conversation; the browser answered the connection prompt first",
      { chatId, toolCallId },
    );
  }

  yield* Effect.gen(function* () {
    const resolved = yield* resolveClientToolCall({
      chatId,
      messageId,
      toolCallId,
      toolName: "createConnection",
      output: { toolkitSlug, ...result },
    });

    if (Option.isNone(resolved)) {
      return yield* mutex.unlock;
    }

    yield* deleteNotificationsByDeleteKeyForAllMembers(
      NotificationKeys.agentConversation(chatId),
    ).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to clear agent attention notifications after resume", {
          cause,
          chatId,
        }),
      ),
    );

    const unlockId = createId();

    yield* mutex.passLock(unlockId);

    yield* scheduleGeneration({
      memberId,
      chatId,
      newUiMessage: resolved.value,
      modelProvider: model.value.modelProvider,
      modelId: model.value.modelId,
      reasoningEffort: model.value.reasoningEffort ?? undefined,
      streamId: createId(),
      unlockId,
    }).pipe(
      Effect.tapError(() =>
        Effect.logError(
          "Passed the conversation lock to a generation that failed to schedule; it stays held until the lease expires",
          { chatId, toolCallId },
        ),
      ),
    );
  }).pipe(Effect.onError(() => Effect.ignore(mutex.unlock)));
});

const pollOnce = Effect.fn("jobs.watchConnection.poll")(function* (options: WatchOptions) {
  const composio = yield* Composio;

  const account = yield* composio.connectedAccounts.get(options.connectedAccountId);

  if (account.status === "ACTIVE") {
    yield* resolveAndResume({ ...options, outcome: "connected" });

    return Option.some(account.status);
  }

  if (TERMINAL_STATUSES.includes(account.status)) {
    yield* resolveAndResume({
      ...options,
      outcome: "failed",
      reason: `${options.toolkitSlug} reported the connection as ${account.status.toLowerCase()}.`,
    });

    return Option.some(account.status);
  }

  return Option.none<string>();
});

export const WatchConnection = createJob({
  id: "watch-connection",
  concurrency: WATCH_CONCURRENCY,
  payload: Schema.Struct({
    memberId: Schema.String,
    chatId: Schema.String,
    messageId: Schema.String,
    toolCallId: Schema.String,
    connectedAccountId: Schema.String,
    toolkitSlug: Schema.String,
    watchId: Schema.String,
  }),
  run: Effect.fn("jobs.watchConnection")(function* ({ watchId, ...options }) {
    const redis = yield* RedisClientService;

    const pollFiber = yield* pollOnce(options).pipe(
      Effect.repeat({
        schedule: Schedule.spaced(POLL_INTERVAL).pipe(
          Schedule.jittered,
          Schedule.upTo(WATCH_BUDGET),
        ),
        until: Option.isSome,
      }),
      Effect.asVoid,
      Effect.fork,
    );

    yield* redis.synchronizedFiberInterrupt(watchId).attachFiber(pollFiber);

    yield* Fiber.join(pollFiber);
  }, Effect.scoped),
});
