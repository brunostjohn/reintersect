import type { FeatureFlagNames } from "@reintersect/effect/services";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { dev } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

export interface ConnectEnabledOptions {
  readonly org: { readonly id: string };
  readonly user: { readonly id: string; readonly email: string };
}

interface FlagEnabledOptions extends ConnectEnabledOptions {
  readonly flag: FeatureFlagNames;
}

const flagEnabledFor = Effect.fn("connect.flagEnabledFor")(function* ({
  flag,
  org,
  user,
}: FlagEnabledOptions) {
  const posthog = yield* PosthogService;

  if (dev) return true;

  return yield* posthog
    .isFeatureEnabled(flag, {
      distinctId: user.id,
      groups: { organization: org.id },
      personProperties: { email: user.email },
    })
    .pipe(
      Effect.catchTag("PosthogError", (error) =>
        Effect.logWarning("Could not evaluate a connect flag", { flag, error }).pipe(
          Effect.as(false),
        ),
      ),
    );
});

export const connectEnabled = (options: ConnectEnabledOptions) =>
  flagEnabledFor({ flag: "connect", ...options });

export const discordConnectEnabled = (subject: Option.Option<ConnectEnabledOptions>) =>
  Option.match(subject, {
    onNone: () => Effect.succeed(false),
    onSome: (options) => flagEnabledFor({ flag: "discord-connect", ...options }),
  });
