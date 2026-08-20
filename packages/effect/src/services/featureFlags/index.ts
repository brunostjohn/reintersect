import type { FeatureFlagsOnlyBoolean } from "#services/posthog/types";
import { Config, Duration, Effect, Option } from "effect";
import { PosthogService } from "#services/posthog/index";
import { RedisClientService } from "#services/redis";

const APP_STAGE = Config.string("APP_STAGE").pipe(Config.withDefault(""));
const IN_PLAYWRIGHT = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false));

export const FEATURE_FLAG_CACHE_EXPIRY = Duration.seconds(60);

interface IsEnabledOptions {
  flag: FeatureFlagsOnlyBoolean;
  distinctId: string;
  orgId: string;
}

const featureFlagCacheKey = ({ flag, distinctId, orgId }: IsEnabledOptions) =>
  `reintersect::feature-flags::{${distinctId}}::${flag}::${orgId}`;

export class FeatureFlagsService extends Effect.Service<FeatureFlagsService>()(
  "@reintersect/effect/featureFlags/FeatureFlagsService",
  {
    accessors: true,
    dependencies: [RedisClientService.Default],
    effect: Effect.gen(function* () {
      const posthog = yield* PosthogService;
      const redis = yield* RedisClientService;

      const bypassed = yield* Effect.all([APP_STAGE, IN_PLAYWRIGHT]).pipe(
        Effect.map(([stage, inPlaywright]) => stage === "local-dev" || inPlaywright),
        Effect.orDie,
      );

      const isEnabled = Effect.fn("featureFlags.isEnabled")(function* (options: IsEnabledOptions) {
        if (bypassed) return true;

        const key = featureFlagCacheKey(options);

        const cached = yield* redis.get(key).pipe(
          Effect.map(Option.fromNullable),
          Effect.catchTag("RedisError", (cause) =>
            Effect.logWarning("Feature flag cache read failed, evaluating remotely", {
              cause,
            }).pipe(Effect.as(Option.none<string>())),
          ),
        );

        if (Option.isSome(cached)) return cached.value === "1";

        const evaluated = yield* posthog
          .evaluateFlags(options.distinctId, {
            flagKeys: [options.flag],
            groups: { organization: options.orgId },
          })
          .pipe(
            Effect.map((flags) => Option.some(flags.isEnabled(options.flag))),
            Effect.catchTag("PosthogError", (cause) =>
              Effect.logError("Feature flag evaluation failed, denying access", { cause }).pipe(
                Effect.as(Option.none<boolean>()),
              ),
            ),
          );
        const enabled = Option.getOrElse(evaluated, () => false);

        yield* redis.set(key, enabled ? "1" : "0", { expire: FEATURE_FLAG_CACHE_EXPIRY }).pipe(
          Effect.ignore,
          Effect.when(() => Option.isSome(evaluated)),
        );

        yield* Effect.annotateCurrentSpan({
          "feature_flag.name": options.flag,
          "feature_flag.enabled": enabled,
        });

        return enabled;
      });

      return { isEnabled };
    }),
  },
) {}
