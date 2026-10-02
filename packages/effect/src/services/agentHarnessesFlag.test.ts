import type { EvaluateFeatureFlagOptions } from "#services/posthog/index";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { PosthogError, PosthogFeatureFlagCause } from "#errors/index";
import { PosthogService } from "#services/posthog/index";
import { PosthogTestLayer } from "#testFixtures/posthog";
import { agentHarnessesEnabled } from "./agentHarnessesFlag";

const environment = vi.hoisted(() => ({ dev: false }));

vi.mock("#utils/dev", () => ({
  get dev() {
    return environment.dev;
  },
}));

const OPTIONS = { orgId: "org-1", userId: "user-1" };

type FlagCall = readonly [name: string, options: EvaluateFeatureFlagOptions];

const posthogLayer = (
  isFeatureEnabled: PosthogService["isFeatureEnabled"],
  calls: Array<FlagCall> = [],
) =>
  Layer.effect(
    PosthogService,
    Effect.map(PosthogService, (posthog) =>
      PosthogService.make({
        ...posthog,
        isFeatureEnabled: (name, options) => {
          calls.push([name, options]);

          return isFeatureEnabled(name, options);
        },
      }),
    ),
  ).pipe(Layer.provide(PosthogTestLayer));

const unreachable = () =>
  Effect.fail(
    new PosthogError({
      cause: new PosthogFeatureFlagCause({
        originalError: Option.none(),
        message: "PostHog is unreachable",
      }),
    }),
  );

describe("agentHarnessesEnabled", () => {
  it.effect("keeps Claude Code and Codex on in development without asking PostHog", () => {
    const calls: Array<FlagCall> = [];

    environment.dev = true;

    return Effect.gen(function* () {
      expect(yield* agentHarnessesEnabled(OPTIONS)).toBe(true);
      expect(calls).toStrictEqual([]);
    }).pipe(
      Effect.provide(posthogLayer(() => Effect.succeed(false), calls)),
      Effect.ensuring(
        Effect.sync(() => {
          environment.dev = false;
        }),
      ),
    );
  });

  it.effect("follows the rollout flag for the acting member and their workspace", () => {
    const calls: Array<FlagCall> = [];

    return Effect.gen(function* () {
      expect(yield* agentHarnessesEnabled(OPTIONS)).toBe(true);
      expect(calls).toStrictEqual([
        ["agent-harnesses", { distinctId: "user-1", groups: { organization: "org-1" } }],
      ]);
    }).pipe(Effect.provide(posthogLayer(() => Effect.succeed(true), calls)));
  });

  it.effect("stays off when the rollout flag is off", () =>
    Effect.gen(function* () {
      expect(yield* agentHarnessesEnabled(OPTIONS)).toBe(false);
    }).pipe(Effect.provide(posthogLayer(() => Effect.succeed(false)))),
  );

  it.effect("counts any failure to evaluate the flag as off", () =>
    Effect.gen(function* () {
      expect(
        yield* agentHarnessesEnabled(OPTIONS).pipe(Effect.provide(posthogLayer(unreachable))),
      ).toBe(false);
      expect(
        yield* agentHarnessesEnabled(OPTIONS).pipe(
          Effect.provide(posthogLayer(() => Effect.die("boom"))),
        ),
      ).toBe(false);
    }),
  );
});
