import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  Composio,
  composioWorkspaceUserId,
  RedisClientService,
} from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Fiber, Match, Option, Schedule, Schema } from "effect";
import { resolveClientToolCall } from "#ai/resolveClientToolCall";
import { createJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { assertAgentWritesAllowed } from "#services/agentWriteGate";
import { GenerationScheduler } from "#services/generationScheduling";
import { MarketingScheduling } from "#services/marketingScheduling";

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

  yield* assertAgentWritesAllowed.pipe(
    Effect.retry({
      schedule: Schedule.spaced(Duration.seconds(1)).pipe(
        Schedule.jittered,
        Schedule.upTo(Duration.minutes(30)),
      ),
      while: (error) => error._tag === "AgentWritesPaused",
    }),
  );

  const conversation = yield* db.memberAgentConversation
    .findUnique({ where: { id: chatId } })
    .pipe(Effect.map(Option.fromNullable));

  const model = Option.flatMap(
    conversation,
    ({ conversationType, modelProvider, modelId, reasoningEffort }) =>
      Option.all({
        modelProvider: Option.fromNullable(modelProvider),
        modelId: Option.fromNullable(modelId),
      }).pipe(Option.map((selection) => ({ ...selection, conversationType, reasoningEffort }))),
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
    const member = yield* db.member
      .findUnique({
        where: { id: memberId },
        select: { userId: true, organizationId: true },
      })
      .pipe(Effect.andThen(Option.fromNullable));
    const resolved = yield* resolveClientToolCall({
      subject: { memberId, orgId: member.organizationId, userId: member.userId },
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

    const requestedAt = yield* Clock.currentTimeMillis;

    yield* db.memberAgentConversation.update({
      where: { id: chatId },
      data: { generationRequestedAt: new Date(requestedAt), generationRequestedById: memberId },
    });

    yield* scheduleGeneration({
      memberId,
      chatId,
      newUiMessage: resolved.value,
      conversationType: model.value.conversationType,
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

interface CaptureOutcomeOptions {
  readonly memberId: string;
  readonly connectedAccountId: string;
  readonly toolkitSlug: string;
}

const captureOutcome = Effect.fn("jobs.watchConnection.captureOutcome")(
  function* ({
    memberId,
    connectedAccountId,
    toolkitSlug,
    ...result
  }: CaptureOutcomeOptions & ConnectionOutcome) {
    const db = yield* PrismaService;
    const composio = yield* Composio;
    const analytics = yield* AnalyticsService;

    const member = yield* db.member
      .findUnique({ where: { id: memberId }, select: { userId: true, organizationId: true } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(member)) return;

    const { userId, organizationId } = member.value;

    const { items } = yield* composio.connectedAccounts.list({
      userIds: [composioWorkspaceUserId(organizationId)],
      toolkitSlugs: [toolkitSlug],
    });

    const scope = Array.some(items, ({ id }) => id === connectedAccountId) ? "workspace" : "member";

    const session = analytics.forSubject({ memberId, orgId: organizationId, userId });

    yield* Match.value(result).pipe(
      Match.when({ outcome: "connected" }, () =>
        session.capture("connection_created", { toolkit_slug: toolkitSlug, scope }),
      ),
      Match.when({ outcome: "failed" }, () =>
        session.capture("connection_failed", {
          toolkit_slug: toolkitSlug,
          scope,
          reason: "integration-rejected",
        }),
      ),
      Match.exhaustive,
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for a resolved connection watch", { cause }),
  ),
);

const pollOnce = Effect.fn("jobs.watchConnection.poll")(function* (options: WatchOptions) {
  const db = yield* PrismaService;
  const composio = yield* Composio;
  const marketing = yield* MarketingScheduling;

  const account = yield* composio.connectedAccounts.get(options.connectedAccountId);

  if (account.status === "ACTIVE") {
    yield* resolveAndResume({ ...options, outcome: "connected" });

    yield* captureOutcome({
      memberId: options.memberId,
      connectedAccountId: options.connectedAccountId,
      toolkitSlug: options.toolkitSlug,
      outcome: "connected",
    });

    yield* db.member.findUnique({ where: { id: options.memberId }, select: { userId: true } }).pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.void,
          onSome: ({ userId }) => marketing.scheduleActivation("connectorConnected", userId),
        }),
      ),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Skipping connector milestone after a member lookup failure", {
          cause,
        }),
      ),
    );

    return Option.some(account.status);
  }

  if (TERMINAL_STATUSES.includes(account.status)) {
    const reason = `${options.toolkitSlug} reported the connection as ${account.status.toLowerCase()}.`;

    yield* resolveAndResume({ ...options, outcome: "failed", reason });

    yield* captureOutcome({
      memberId: options.memberId,
      connectedAccountId: options.connectedAccountId,
      toolkitSlug: options.toolkitSlug,
      outcome: "failed",
      reason,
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
