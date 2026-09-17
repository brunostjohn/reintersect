import { parseScopeKey } from "@reintersect/agent-memory";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { refreshScopeProfile } from "#memory/profile";

export const RefreshMemoryProfile = createJob({
  id: "refresh-memory-profile",
  payload: Schema.Struct({ organizationId: Schema.String, scopeKey: Schema.String }),
  concurrency: 4,
  run: Effect.fn("jobs.refreshMemoryProfile")(function* ({ organizationId, scopeKey }) {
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

    yield* refreshScopeProfile({ scope: scope.value });
  }),
});
