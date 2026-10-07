import type { AIProviderCause, AIProviderLimitWindow } from "@reintersect/effect/errors";
import type { AgentErrorData } from "#exports/ai/index";
import type { HarnessLimitScope } from "./harnessAccountSignalReading";
import type { HarnessSwapStep } from "./harnessAccountSwitch";
import type { HarnessAccountSwapTurn, HarnessModelAccount } from "./types";
import { AIProviderUsageLimitReachedCause, AiGenerationError } from "@reintersect/effect/errors";
import { AnalyticsService, blockedUntil, modelFamily } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, Order, pipe, Ref } from "effect";
import { scheduledResumeAgentError } from "#ai/agentError";
import { AgentTurnResumeScheduling } from "#services/agentTurnResumeScheduling";
import { listHarnessAccounts } from "./harnessAccountSwitch";

const AUTO_RESUME_HORIZON = Duration.hours(5);
const RESUME_GRACE = Duration.minutes(1);

interface EarliestAccountResetOptions {
  readonly accounts: ReadonlyArray<HarnessModelAccount>;
  readonly family: Option.Option<string>;
  readonly now: number;
}

const earliestAccountReset = ({ accounts, family, now }: EarliestAccountResetOptions) => {
  const resets = pipe(
    accounts,
    Array.filter(({ refreshFailedAt }) => Option.isNone(refreshFailedAt)),
    Array.filterMap((account) => blockedUntil(account, family)),
    Array.filter((until) => until.getTime() > now),
  );

  return {
    blocked: resets.length,
    earliest: Array.match(resets, {
      onEmpty: () => Option.none<Date>(),
      onNonEmpty: (dates) => Option.some(Array.min(dates, Order.Date)),
    }),
  };
};

const resumedBefore = (priorFailure: Option.Option<AgentErrorData>) =>
  Option.exists(
    priorFailure,
    ({ kind, nextAttemptAt }) => kind === "provider-usage-limit" && nextAttemptAt !== undefined,
  );

interface ScheduleAutoResumeOptions extends HarnessSwapStep {
  readonly limit: AIProviderUsageLimitReachedCause;
  readonly reset: Option.Option<Date>;
  readonly now: number;
}

const scheduleAutoResume = Effect.fn("harness.scheduleAutoResume")(function* ({
  turn,
  state,
  limit,
  reset,
  now,
}: ScheduleAutoResumeOptions) {
  const analytics = yield* AnalyticsService;
  const scheduling = yield* Effect.serviceOption(AgentTurnResumeScheduling);

  const soon = pipe(
    reset,
    Option.filter((at) => at.getTime() - now <= Duration.toMillis(AUTO_RESUME_HORIZON)),
    Option.filter(() => !resumedBefore(turn.priorFailure)),
  );

  if (Option.isNone(soon)) return;
  if (Option.isNone(scheduling)) {
    return yield* Effect.logWarning("No scheduler can resume this agent reply after its reset", {
      conversationId: turn.conversationId,
    });
  }

  const resumeAt = soon.value.getTime() + Duration.toMillis(RESUME_GRACE);

  yield* scheduling.value
    .scheduleResume({
      conversationId: turn.conversationId,
      memberId: turn.user.memberId,
      assistantMessageId: yield* Ref.get(turn.replyMessageId),
      failedStreamId: turn.streamId,
      resumeAt,
    })
    .pipe(
      Effect.zipRight(
        Ref.set(
          state.resumeCard,
          Option.some(scheduledResumeAgentError({ cause: limit, resumeAt })),
        ),
      ),
      Effect.zipRight(
        analytics.forSubject(turn.user).capture("agent_turn_resume_scheduled", {
          conversation_id: turn.conversationId,
          agent_kind: turn.kind,
          resets_in_ms: soon.value.getTime() - now,
          requested_by: "automatic",
          $insert_id: `agent-turn-resume-scheduled-${turn.streamId}`,
        }),
      ),
      Effect.catchTags({
        AddJobError: (error) =>
          Effect.logWarning("Failed to schedule the agent reply's resume", {
            conversationId: turn.conversationId,
            errorTag: error._tag,
          }),
        GetQueueError: (error) =>
          Effect.logWarning("Failed to schedule the agent reply's resume", {
            conversationId: turn.conversationId,
            errorTag: error._tag,
          }),
      }),
    );
});

const isUsageLimit = (cause: AIProviderCause): cause is AIProviderUsageLimitReachedCause =>
  cause._tag === "AIProviderUsageLimitReachedCause";

interface ExhaustedLimitOptions {
  readonly turn: HarnessAccountSwapTurn;
  readonly cause: Option.Option<AIProviderCause>;
  readonly scope: HarnessLimitScope;
  readonly blocked: number;
  readonly reset: Option.Option<Date>;
}

const exhaustedLimit = ({ turn, cause, scope, blocked, reset }: ExhaustedLimitOptions) => {
  const reported = Option.filter(cause, isUsageLimit);

  return new AIProviderUsageLimitReachedCause({
    provider: turn.provider,
    window: Option.match(reported, {
      onNone: (): AIProviderLimitWindow => "unknown",
      onSome: ({ window }) => window,
    }),
    scope: scope === "account" ? "account" : "model",
    planType: Option.flatMap(reported, ({ planType }) => planType),
    resetsAt: pipe(
      reset,
      Option.map((at) => Math.ceil(at.getTime() / 1000)),
      Option.orElse(() => Option.flatMap(reported, ({ resetsAt }) => resetsAt)),
    ),
    promoMessage: Option.none(),
    accountsExhausted: Option.liftPredicate(blocked, (count) => count > 1),
    originalError: Option.flatMap(reported, ({ originalError }) => originalError),
    message: "Every connected account reached its usage limit",
  });
};

export interface ExhaustedAccountsOptions extends HarnessSwapStep {
  readonly cause: Option.Option<AIProviderCause>;
  readonly scope: HarnessLimitScope;
}

export const exhaustedAccountsFailure = Effect.fn("harness.exhaustedAccounts")(function* ({
  turn,
  state,
  cause,
  scope,
}: ExhaustedAccountsOptions) {
  const accounts = yield* listHarnessAccounts(turn);
  const now = yield* Clock.currentTimeMillis;

  const { blocked, earliest } = earliestAccountReset({
    accounts,
    family: modelFamily(turn.provider, turn.modelId),
    now,
  });
  const limit = exhaustedLimit({ turn, cause, scope, blocked, reset: earliest });

  yield* scheduleAutoResume({ turn, state, limit, reset: earliest, now });

  return new AiGenerationError({ cause: limit });
});
