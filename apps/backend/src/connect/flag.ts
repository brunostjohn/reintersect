import { PosthogService } from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
import { Effect } from "effect";

const CONNECT_FLAG = "connect";

export interface ConnectEnabledOptions {
  readonly org: { readonly id: string };
  readonly user: { readonly id: string; readonly email: string };
}

export const connectEnabled = Effect.fn("connect.enabledFor")(function* ({
  org,
  user,
}: ConnectEnabledOptions) {
  const posthog = yield* PosthogService;

  if (dev) return true;

  return yield* posthog
    .isFeatureEnabled(CONNECT_FLAG, {
      distinctId: user.id,
      groups: { organization: org.id },
      personProperties: { email: user.email },
    })
    .pipe(
      Effect.catchTag("PosthogError", (error) =>
        Effect.logWarning("Could not evaluate the connect flag", error).pipe(Effect.as(false)),
      ),
    );
});
