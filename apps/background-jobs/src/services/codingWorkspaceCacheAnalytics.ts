import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect } from "effect";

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
