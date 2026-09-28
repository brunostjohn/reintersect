import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { PosthogError, PosthogFeatureFlagCause } from "#errors/index";
import { PosthogService } from "#services/posthog/index";
import { PosthogTestLayer } from "#testFixtures/posthog";
import { slackImportEnabled } from "./flag";

vi.mock("#utils/dev", () => ({ dev: false }));

const OPTIONS = { organizationId: "org-1", userId: "user-1" };

const posthogLayer = (isFeatureEnabled: PosthogService["isFeatureEnabled"]) =>
  Layer.effect(
    PosthogService,
    Effect.map(PosthogService, (posthog) => PosthogService.make({ ...posthog, isFeatureEnabled })),
  ).pipe(Layer.provide(PosthogTestLayer));

describe("slackImportEnabled", () => {
  it.effect("returns the PostHog flag outside development", () =>
    Effect.gen(function* () {
      const enabled = yield* slackImportEnabled(OPTIONS);

      expect(enabled).toBe(true);
    }).pipe(Effect.provide(posthogLayer(() => Effect.succeed(true)))),
  );

  it.effect("treats a PostHog failure as disabled", () =>
    Effect.gen(function* () {
      const enabled = yield* slackImportEnabled(OPTIONS);

      expect(enabled).toBe(false);
    }).pipe(
      Effect.provide(
        posthogLayer(() =>
          Effect.fail(
            new PosthogError({
              cause: new PosthogFeatureFlagCause({
                originalError: Option.none(),
                message: "Failed to evaluate feature flag",
              }),
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("lets a defect propagate", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(slackImportEnabled(OPTIONS));

      expect(exit).toStrictEqual(Exit.die("boom"));
    }).pipe(Effect.provide(posthogLayer(() => Effect.die("boom")))),
  );
});
