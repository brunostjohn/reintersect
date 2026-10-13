import { parseScopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option, pipe, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { refreshScopeProfile } from "#memory/profile";
import { MemoryScheduling, profileRefreshDeferralMs } from "#memory/scheduling";

export const RefreshMemoryProfile = createJob({
  id: "refresh-memory-profile",
  payload: Schema.Struct({
    bypassThrottle: Schema.optionalWith(Schema.Boolean, { default: () => false }),
    organizationId: Schema.String,
    scopeKey: Schema.String,
  }),
  concurrency: 4,
  run: Effect.fn("jobs.refreshMemoryProfile")(function* ({
    bypassThrottle,
    organizationId,
    scopeKey,
  }) {
    const db = yield* PrismaService;
    const memoryScheduling = yield* MemoryScheduling;

    const enabled = yield* memoryEnabled({ organizationId });

    if (!enabled) {
      return yield* logMemoryOff({ job: "refresh-memory-profile", organizationId });
    }

    const scope = parseScopeKey({ organizationId, scopeKey });

    if (Option.isNone(scope)) {
      return yield* Effect.logWarning("Skipped a memory profile refresh for an unknown scope", {
        organizationId,
        scopeKey,
      });
    }

    const summarizedAt = yield* db.agentMemoryScopeProfile
      .findUnique({
        where: { organizationId_scopeKey: { organizationId, scopeKey } },
        select: { summarizedAt: true },
      })
      .pipe(
        Effect.map(Option.fromNullable),
        Effect.map(Option.flatMapNullable((row) => row.summarizedAt)),
      );
    const nowMillis = yield* Clock.currentTimeMillis;
    const deferral = pipe(
      profileRefreshDeferralMs({ nowMillis, summarizedAt }),
      Option.filter(() => !bypassThrottle),
    );

    yield* Effect.annotateCurrentSpan({
      "memory.profile.bypass_throttle": bypassThrottle,
      "memory.profile.deferred": Option.isSome(deferral),
    });

    if (Option.isSome(deferral)) {
      return yield* memoryScheduling.scheduleDeferredProfileRefresh({
        delayMs: deferral.value,
        organizationId,
        scopeKey,
      });
    }

    yield* refreshScopeProfile({ scope: scope.value });
  }),
});
