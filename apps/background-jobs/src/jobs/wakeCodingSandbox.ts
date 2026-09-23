import type { AgentCodingWakeFailureReason } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  RedisClientService,
  VercelSandboxAccessDeniedError,
  VercelSandboxAuthenticationError,
  VercelSandboxCommandNotFoundError,
  VercelSandboxConfigurationError,
  VercelSandboxConflictError,
  VercelSandboxFileNotFoundError,
  VercelSandboxNotDirectoryError,
  VercelSandboxNotFoundError,
  VercelSandboxOperationFailedError,
  VercelSandboxPermissionDeniedError,
  VercelSandboxRateLimitedError,
  VercelSandboxStreamInterruptedError,
  VercelSandboxTimedOutError,
} from "@reintersect/effect/services";
import { Cause, Clock, Effect, Match, Option, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { createJob } from "#lib/jobs/index";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";

export class WakeLockBusyError extends Schema.TaggedError<WakeLockBusyError>()(
  "WakeLockBusyError",
  { conversationId: Schema.String },
) {}

const WakeFailure = Schema.Union(
  WakeLockBusyError,
  CodingEnvironmentUnavailableError,
  CodingActionableError,
  VercelSandboxConfigurationError,
  VercelSandboxAuthenticationError,
  VercelSandboxAccessDeniedError,
  VercelSandboxNotFoundError,
  VercelSandboxFileNotFoundError,
  VercelSandboxNotDirectoryError,
  VercelSandboxPermissionDeniedError,
  VercelSandboxCommandNotFoundError,
  VercelSandboxRateLimitedError,
  VercelSandboxTimedOutError,
  VercelSandboxConflictError,
  VercelSandboxStreamInterruptedError,
  VercelSandboxOperationFailedError,
);

const classifyWakeFailure = Match.type<typeof WakeFailure.Type>().pipe(
  Match.tag("CodingEnvironmentUnavailableError", () => "environment_unavailable" as const),
  Match.tag("CodingActionableError", () => "actionable" as const),
  Match.tag(
    "VercelSandboxConfigurationError",
    "VercelSandboxAuthenticationError",
    "VercelSandboxAccessDeniedError",
    "VercelSandboxNotFoundError",
    "VercelSandboxFileNotFoundError",
    "VercelSandboxNotDirectoryError",
    "VercelSandboxPermissionDeniedError",
    "VercelSandboxCommandNotFoundError",
    "VercelSandboxRateLimitedError",
    "VercelSandboxTimedOutError",
    "VercelSandboxConflictError",
    "VercelSandboxStreamInterruptedError",
    "VercelSandboxOperationFailedError",
    () => "provider" as const,
  ),
  Match.tag("WakeLockBusyError", () => "unexpected" as const),
  Match.exhaustive,
);

const wakeFailureReason = (cause: Cause.Cause<unknown>): AgentCodingWakeFailureReason =>
  Cause.failureOption(cause).pipe(
    Option.filter(Schema.is(WakeFailure)),
    Option.match({ onNone: () => "unexpected" as const, onSome: classifyWakeFailure }),
  );

const WakeCodingSandboxPayload = Schema.Struct({
  conversationId: Schema.String,
  memberId: Schema.String,
  orgId: Schema.String,
  userId: Schema.String,
});

interface CaptureWakeFailedOptions {
  readonly payload: typeof WakeCodingSandboxPayload.Type;
  readonly startedAt: number;
  readonly cause: Cause.Cause<unknown>;
}

const captureWoken = Effect.fn("jobs.wakeCodingSandbox.captureWoken")(
  function* (
    { payload, startedAt }: Omit<CaptureWakeFailedOptions, "cause">,
    properties:
      | { readonly outcome: "running" }
      | { readonly outcome: "failed"; readonly failure_reason: AgentCodingWakeFailureReason },
  ) {
    const analytics = yield* AnalyticsService;

    const finishedAt = yield* Clock.currentTimeMillis;
    const { conversationId, memberId, orgId, userId } = payload;
    yield* analytics.forSubject({ memberId, orgId, userId }).capture("agent_coding_sandbox_woken", {
      conversation_id: conversationId,
      duration_ms: finishedAt - startedAt,
      ...properties,
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for a woken coding sandbox", { cause }),
  ),
);

const revertFailedWake = Effect.fn("jobs.wakeCodingSandbox.revert")(function* ({
  payload,
  startedAt,
  cause,
}: CaptureWakeFailedOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const reverted = yield* db.memberAgentConversationCodingSandbox.updateMany({
    where: { conversationId: payload.conversationId, state: "Provisioning" },
    data: { state: "Stopped", wakeFailedAt: new Date(now) },
  });
  yield* captureWoken(
    { payload, startedAt },
    { outcome: "failed", failure_reason: wakeFailureReason(cause) },
  ).pipe(Effect.when(() => reverted.count > 0));
});

const findProvisioning = Effect.fn("jobs.wakeCodingSandbox.findProvisioning")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationCodingSandbox
    .findFirst({
      where: { conversationId, state: "Provisioning" },
      select: { updatedAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));
});

export const WakeCodingSandbox = createJob({
  id: "wake-coding-sandbox",
  payload: WakeCodingSandboxPayload,
  run: Effect.fn("jobs.wakeCodingSandbox")(function* (payload) {
    const redis = yield* RedisClientService;
    const workspace = yield* CodingWorkspace;
    const scheduling = yield* CodingRuntimeScheduling;

    const { conversationId, memberId, orgId, userId } = payload;
    if (Option.isNone(yield* findProvisioning(conversationId))) return;

    const mutex = redis.synchronizedMutex(conversationId);
    yield* mutex.unsafeLock.pipe(
      Effect.catchTag("MutexLockAlreadyHeldError", () =>
        Effect.fail(new WakeLockBusyError({ conversationId })),
      ),
    );
    yield* Effect.addFinalizer(() => Effect.ignore(mutex.unlock));

    if (Option.isNone(yield* findProvisioning(conversationId))) return;

    const startedAt = yield* Clock.currentTimeMillis;
    yield* workspace.sandbox({ retention: "keep" }).pipe(
      Effect.provideService(CurrentUser, { memberId, orgId, userId }),
      Effect.provideService(CodingConversationContext, { conversationId }),
      Effect.ensuring(workspace.clearTouchedRepositories(conversationId)),
      Effect.onError((cause) =>
        revertFailedWake({ payload, startedAt, cause }).pipe(
          Effect.catchAllCause((revertCause) =>
            Effect.logError("Failed to revert a coding sandbox after a failed wake", {
              cause: revertCause,
            }),
          ),
        ),
      ),
    );
    yield* scheduling.scheduleSandboxStop(conversationId);
    yield* captureWoken({ payload, startedAt }, { outcome: "running" });
  }, Effect.scoped),
  onFinalFailure: Effect.fn("jobs.wakeCodingSandbox.onFinalFailure")(function* (payload, cause) {
    const pending = yield* findProvisioning(payload.conversationId);

    yield* Option.match(pending, {
      onNone: () => Effect.void,
      onSome: ({ updatedAt }) =>
        revertFailedWake({ payload, startedAt: updatedAt.getTime(), cause }),
    });
  }),
});
