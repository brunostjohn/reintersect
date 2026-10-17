import { PosthogService } from "@reintersect/effect/services/posthog";
import { dev } from "@reintersect/effect/utils";
import { Effect } from "effect";

const MEMORY_EXTRAS_FLAG = "memoryExtras";

export interface MemoryExtrasEnabledOptions {
  readonly org: { readonly id: string };
  readonly user: { readonly id: string; readonly email: string };
}

export const memoryExtrasEnabled = Effect.fn("memory.extrasEnabledFor")(function* ({
  org,
  user,
}: MemoryExtrasEnabledOptions) {
  const posthog = yield* PosthogService;

  if (dev) return true;

  return yield* posthog
    .isFeatureEnabled(MEMORY_EXTRAS_FLAG, {
      distinctId: user.id,
      groups: { organization: org.id },
      personProperties: { email: user.email },
    })
    .pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not evaluate the memory extras flag", cause).pipe(
          Effect.as(false),
        ),
      ),
    );
});
