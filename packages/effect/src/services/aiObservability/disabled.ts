import type { AiObservabilitySettings } from "#services/aiObservability/types";
import { Config, Effect, Layer, Option } from "effect";
import { AiObservability, makeAiObservability } from "#services/aiObservability/service";
import { PosthogService } from "#services/posthog/index";

export const DISABLED_AI_OBSERVABILITY_SETTINGS: AiObservabilitySettings = {
  privacyMode: true,
  source: "local",
};

export const AiObservabilityDisabled = Layer.succeed(
  AiObservability,
  new AiObservability(
    makeAiObservability({ settings: DISABLED_AI_OBSERVABILITY_SETTINGS, send: () => Effect.void }),
  ),
);

const posthogCredentials = Effect.all({
  token: Config.option(Config.redacted("POSTHOG_API_TOKEN")),
  personalKey: Config.option(Config.redacted("POSTHOG_PERSONAL_API_KEY")),
});

export const AiObservabilityFromConfig = Layer.unwrapEffect(
  Effect.map(posthogCredentials, ({ token, personalKey }) =>
    Option.isSome(token) && Option.isSome(personalKey)
      ? AiObservability.Default.pipe(Layer.provide(PosthogService.Default))
      : AiObservabilityDisabled,
  ),
);
