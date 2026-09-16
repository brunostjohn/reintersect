import { createId } from "@paralleldrive/cuid2";
import {
  type AgentCodingCommandContinuationState,
  type AgentCodingCommandState,
  PrismaService,
} from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Layer, Option } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  CODING_CACHE_SAVE_DELAY,
  CODING_SANDBOX_STOP_DELAY,
  claimCodingCommandContinuation,
  releaseCodingCommandContinuation,
} from "#exports/services/codingRuntime";
import { AGENT_WRITES_PAUSED_KEY } from "#services/agentWriteGate";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];
const STALE_CONTINUATION_CLAIM_TIMEOUT = Duration.minutes(10);

interface ContinuationMember {
  readonly id: string;
  readonly deactivated: boolean;
  readonly organizationId: string;
}

const continuationModelReady = (conversation: {
  readonly modelProvider: string | null;
  readonly modelId: string | null;
}): conversation is { readonly modelProvider: string; readonly modelId: string } =>
  conversation.modelProvider !== null && conversation.modelId !== null;

const continuationAllowed = (
  conversation: { readonly deletedAt: Date | null; readonly organizationId: string },
  member: ContinuationMember | null,
): member is ContinuationMember =>
  conversation.deletedAt === null && canInitiateContinuation(member, conversation.organizationId);

const canInitiateContinuation = (
  member: ContinuationMember | null,
  organizationId: string,
): member is ContinuationMember =>
  member !== null && !member.deactivated && member.organizationId === organizationId;

export const CodingRuntimeSchedulerLive = Layer.effect(
  CodingRuntimeScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    const scheduleCommandWatch = Effect.fn("codingRuntime.scheduleCommandWatch")(function* (
      commandId: string,
      attempt: number,
      delay = Duration.zero,
    ) {
      yield* schedule("watch-coding-command", {
        payload: { commandId },
        idempotencyKey: `${commandId}-${attempt}`,
        delay: Duration.toMillis(delay),
        attempts: 8,
        backoff: { type: "exponential", delay: 1000 },
      });
    });

    const deferPendingContinuation = Effect.fn("codingRuntime.deferPendingContinuation")(function* (
      commandId: string,
      watchAttempts: number,
    ) {
      const db = yield* PrismaService;
      const attempt = watchAttempts + 1;
      const retry = yield* db.memberAgentConversationCodingCommand.updateMany({
        where: { id: commandId, continuationState: "Pending", watchAttempts },
        data: { watchAttempts: attempt },
      });
      yield* scheduleCommandWatch(commandId, attempt, Duration.seconds(1)).pipe(
        Effect.when(() => retry.count === 1),
      );
    });

    const reclaimStaleContinuation = Effect.fn("codingRuntime.reclaimStaleContinuation")(
      function* (command: {
        readonly id: string;
        readonly continuationState: AgentCodingCommandContinuationState;
        readonly continuationClaimedAt: Date | null;
      }) {
        const db = yield* PrismaService;
        const staleClaimCutoff = new Date(
          (yield* Clock.currentTimeMillis) - Duration.toMillis(STALE_CONTINUATION_CLAIM_TIMEOUT),
        );
        if (
          command.continuationState !== "Claimed" ||
          command.continuationClaimedAt === null ||
          command.continuationClaimedAt >= staleClaimCutoff
        ) {
          return false;
        }

        const released = yield* db.memberAgentConversationCodingCommand.updateMany({
          where: {
            id: command.id,
            continuationState: "Claimed",
            continuationClaimedAt: command.continuationClaimedAt,
          },
          data: {
            continuationState: "Pending",
            continuationClaimId: null,
            continuationClaimedAt: null,
          },
        });

        return released.count === 1;
      },
    );

    const continuationEligible = Effect.fn("codingRuntime.continuationEligible")(
      function* (command: {
        readonly id: string;
        readonly continuationState: AgentCodingCommandContinuationState;
        readonly continuationClaimedAt: Date | null;
      }) {
        if (command.continuationState === "Pending") return true;

        return yield* reclaimStaleContinuation(command);
      },
    );

    const scheduleContinuation = Effect.fn("codingRuntime.scheduleContinuation")(function* (
      commandId: string,
    ) {
      const db = yield* PrismaService;
      const redisOption = yield* Effect.serviceOption(RedisClientService);
      if (Option.isNone(redisOption)) return;
      const redis = redisOption.value;

      if ((yield* redis.get(AGENT_WRITES_PAUSED_KEY)) !== null) return;

      const pending = yield* db.memberAgentConversationCodingCommand.findUnique({
        where: { id: commandId },
        include: {
          initiatedByMember: true,
          sandbox: { include: { conversation: true } },
        },
      });
      if (pending === null) return;
      if (!(yield* continuationEligible(pending))) return;

      const { conversation } = pending.sandbox;
      if (!continuationModelReady(conversation)) return;
      const initiatingMember = pending.initiatedByMember;
      if (!continuationAllowed(conversation, initiatingMember)) {
        yield* db.memberAgentConversationCodingCommand.updateMany({
          where: { id: commandId, continuationState: "Pending" },
          data: { continuationState: "Disabled" },
        });

        return;
      }

      const initiatingMemberId = initiatingMember.id;
      const streamId = createId();
      const unlockId = createId();
      const mutex = redis.synchronizedMutex(conversation.id);
      const locked = yield* mutex.unsafeLock.pipe(
        Effect.as(true),
        Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
      );
      if (!locked) {
        yield* deferPendingContinuation(commandId, pending.watchAttempts);

        return;
      }

      const claimed = yield* claimCodingCommandContinuation(commandId, streamId);
      if (Option.isNone(claimed)) {
        yield* mutex.unlock.pipe(Effect.ignore);
        return;
      }

      yield* mutex.passLock(unlockId).pipe(Effect.onError(() => mutex.unlock.pipe(Effect.ignore)));
      const now = yield* Clock.currentTimeMillis;
      yield* db.memberAgentConversation.update({
        where: { id: conversation.id },
        data: {
          generationRequestedAt: new Date(now),
          generationRequestedById: initiatingMemberId,
        },
      });
      yield* schedule("run-generation", {
        idempotencyKey: `coding-continuation-${commandId}-${streamId}`,
        payload: {
          memberId: initiatingMemberId,
          continuationCommandId: commandId,
          chatId: conversation.id,
          modelProvider: conversation.modelProvider,
          modelId: conversation.modelId,
          streamId,
          reasoningEffort: conversation.reasoningEffort ?? undefined,
          unlockId,
        },
      }).pipe(
        Effect.onError(() =>
          Effect.all([
            releaseCodingCommandContinuation(commandId, streamId).pipe(Effect.ignore),
            redis.synchronizedMutex(conversation.id, { unlockId }).unlock.pipe(Effect.ignore),
          ]),
        ),
      );
    });

    return {
      deferSandboxStop: Effect.fn("codingRuntime.deferSandboxStop")(function* (options) {
        const now = yield* Clock.currentTimeMillis;
        yield* schedule("stop-coding-sandbox", {
          payload: {
            conversationId: options.conversationId,
            lifecycleRevision: options.lifecycleRevision,
          },
          idempotencyKey: `${options.conversationId}-${options.lifecycleRevision}-${options.deadline}`,
          delay: Math.max(0, options.deadline - now),
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        });
      }),
      scheduleCommandWatch,
      scheduleSandboxStop: Effect.fn("codingRuntime.scheduleSandboxStop")(function* (
        conversationId: string,
      ) {
        const db = yield* PrismaService;

        const sandbox = yield* db.memberAgentConversationCodingSandbox
          .findUnique({ where: { conversationId }, select: { lifecycleRevision: true } })
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isNone(sandbox)) return;

        yield* schedule("stop-coding-sandbox", {
          payload: { conversationId, lifecycleRevision: sandbox.value.lifecycleRevision },
          idempotencyKey: `${conversationId}-${sandbox.value.lifecycleRevision}`,
          delay: Duration.toMillis(CODING_SANDBOX_STOP_DELAY),
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        });
      }),
      scheduleCacheSave: Effect.fn("codingRuntime.scheduleCacheSave")(function* (options) {
        const now = yield* Clock.currentTimeMillis;
        const delay = Duration.toMillis(CODING_CACHE_SAVE_DELAY);

        yield* schedule("save-coding-caches", {
          payload: options,
          idempotencyKey: `${options.conversationId}-${now}`,
          delay,
          deduplication: {
            id: `save-coding-caches-${options.conversationId}`,
            ttl: delay,
            replace: true,
            extend: true,
          },
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        });
      }),
      resumeCommandWatches: Effect.fn("codingRuntime.resumeCommandWatches")(function* (
        conversationId: string,
      ) {
        const db = yield* PrismaService;

        const commands = yield* db.memberAgentConversationCodingCommand.findMany({
          where: { state: { in: ACTIVE_COMMAND_STATES }, sandbox: { conversationId } },
          select: { id: true, watchAttempts: true },
        });

        yield* Effect.forEach(
          commands,
          ({ id, watchAttempts }) => scheduleCommandWatch(id, watchAttempts),
          { discard: true },
        );
      }),
      scheduleContinuation,
      schedulePendingContinuations: Effect.fn("codingRuntime.schedulePendingContinuations")(
        function* (conversationId: string) {
          const db = yield* PrismaService;
          const staleClaimCutoff = new Date(
            (yield* Clock.currentTimeMillis) - Duration.toMillis(STALE_CONTINUATION_CLAIM_TIMEOUT),
          );
          const pending = yield* db.memberAgentConversationCodingCommand.findFirst({
            where: {
              sandbox: { conversationId, conversation: { deletedAt: null } },
              OR: [
                { continuationState: "Pending" },
                {
                  continuationState: "Claimed",
                  continuationClaimedAt: { lt: staleClaimCutoff },
                },
              ],
            },
            orderBy: { finishedAt: "asc" },
            select: { id: true },
          });

          if (pending !== null) yield* scheduleContinuation(pending.id);
        },
      ),
    };
  }),
);
