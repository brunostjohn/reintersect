import type { ConfigError } from "effect";
import type {
  AiEventSource,
  AiObservabilitySettings,
  CaptureGenerationOptions,
} from "#services/aiObservability/types";
import { Config, Effect } from "effect";
import { isFixtureModelId } from "#services/userModelCredentials/fixtureModels";

export const AI_LIB = "reintersect";
export const AI_LIB_VERSION = "1";
export const FIXTURE_PROVIDER_ID = "reintersect.fixture";

const defaultSource = Config.string("APP_STAGE").pipe(
  Config.withDefault(""),
  Config.map((stage): AiEventSource => (stage === "local-dev" ? "local" : "production")),
);

export const aiObservabilitySettings: Effect.Effect<
  AiObservabilitySettings,
  ConfigError.ConfigError
> = Effect.all({
  privacyMode: Config.boolean("POSTHOG_AI_PRIVACY_MODE").pipe(Config.withDefault(false)),
  source: Config.literal(
    "production",
    "eval",
    "local",
  )("POSTHOG_AI_SOURCE").pipe(Config.orElse(() => defaultSource)),
});

export const isFixtureGeneration = (
  options: Pick<CaptureGenerationOptions, "model" | "providerId">,
) => isFixtureModelId(options.model) || options.providerId === FIXTURE_PROVIDER_ID;
