import { PosthogService } from "@reintersect/effect/services/posthog";
import { dev } from "@reintersect/effect/utils";
import { Effect } from "effect";

const CALLS_LIVE_FLAG = "callsLive";

export interface CallsLiveEnabledOptions {
  readonly org: { readonly id: string };
  readonly user: { readonly id: string; readonly email: string };
}

export const callsLiveEnabled = Effect.fn("calls.liveEnabledFor")(function* ({
  org,
  user,
}: CallsLiveEnabledOptions) {
  const posthog = yield* PosthogService;

  if (dev) return true;

  return yield* posthog
    .isFeatureEnabled(CALLS_LIVE_FLAG, {
      distinctId: user.id,
      groups: { organization: org.id },
      personProperties: { email: user.email },
    })
    .pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not evaluate the calls live flag", cause).pipe(Effect.as(false)),
      ),
    );
});
