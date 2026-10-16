import { PosthogService } from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
import { Effect } from "effect";

const INTEGRATIONS_FLAG = "integrations";

export interface IntegrationsEnabledOptions {
  readonly org: { readonly id: string };
  readonly user: { readonly id: string; readonly email: string };
}

export const integrationsEnabled = Effect.fn("apps.integrationsEnabled")(function* ({
  org,
  user,
}: IntegrationsEnabledOptions) {
  const posthog = yield* PosthogService;

  if (dev) return true;

  return yield* posthog
    .isFeatureEnabled(INTEGRATIONS_FLAG, {
      distinctId: user.id,
      groups: { organization: org.id },
      personProperties: { email: user.email },
    })
    .pipe(
      Effect.catchTag("PosthogError", (error) =>
        Effect.logWarning("Could not evaluate the integrations flag", error).pipe(Effect.as(false)),
      ),
    );
});
