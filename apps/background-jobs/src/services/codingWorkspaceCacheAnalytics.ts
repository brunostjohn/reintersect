import type { AgentCodingSetupStage } from "@reintersect/effect/services";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect } from "effect";

interface CaptureSetupFailedOptions {
  readonly conversationId: string;
  readonly repositoryId: string;
  readonly failingStage: AgentCodingSetupStage;
}

export const captureSetupFailed = Effect.fn("codingWorkspace.captureSetupFailed")(
  function* (options: CaptureSetupFailedOptions) {
    const analytics = yield* AnalyticsService;
    const { memberId, orgId, userId } = yield* CurrentUser;

    yield* analytics.forSubject({ memberId, orgId, userId }).capture("agent_coding_setup_failed", {
      conversation_id: options.conversationId,
      repository_id: options.repositoryId,
      failing_stage: options.failingStage,
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for a repository setup failure", { cause }),
  ),
);

interface CaptureRepositoryOpenedOptions {
  readonly conversationId: string;
  readonly repositoryId: string;
  readonly repositoryFullName: string;
  readonly branchName: string;
  readonly setupDurationMilliseconds: number;
  readonly setupWarningCount: number;
}

export const captureRepositoryOpened = Effect.fn("codingWorkspace.captureRepositoryOpened")(
  function* (options: CaptureRepositoryOpenedOptions) {
    const analytics = yield* AnalyticsService;
    const { memberId, orgId, userId } = yield* CurrentUser;

    yield* analytics
      .forSubject({ memberId, orgId, userId })
      .capture("agent_coding_repository_opened", {
        conversation_id: options.conversationId,
        repository_id: options.repositoryId,
        setup_duration_ms: options.setupDurationMilliseconds,
        setup_warning_count: options.setupWarningCount,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for an opened repository", { cause }),
  ),
);

interface CaptureCacheBypassChangedOptions {
  readonly conversationId: string;
  readonly repositoryId: string;
  readonly cacheBypassed: boolean;
}

export const captureCacheBypassChanged = Effect.fn("codingWorkspace.captureCacheBypassChanged")(
  function* (options: CaptureCacheBypassChangedOptions) {
    const analytics = yield* AnalyticsService;
    const { memberId, orgId, userId } = yield* CurrentUser;

    yield* analytics
      .forSubject({ memberId, orgId, userId })
      .capture("agent_coding_cache_bypass_changed", {
        conversation_id: options.conversationId,
        repository_id: options.repositoryId,
        cache_bypassed: options.cacheBypassed,
      });
  },
  Effect.catchAllCause(() => Effect.logWarning("Failed to record a cache bypass setting change")),
);
