import type { EvaluateFeatureFlagOptions } from "@reintersect/effect/services/posthog";
import { describe, expect, it } from "@effect/vitest";
import { PosthogError, PosthogFeatureFlagCause } from "@reintersect/effect/errors";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { type Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { circleAgentEnabled } from "#circleAgent/flag";

const ORG_ID = "org_1";
const USER_ID = "user_1";

type FlagCall = readonly [name: string, options: EvaluateFeatureFlagOptions];

interface StubOptions {
  readonly calls?: FlagCall[];
  readonly isFeatureEnabled?: () => Effect.Effect<boolean, Error>;
}

const posthogStub = ({ calls, isFeatureEnabled }: StubOptions) =>
  Layer.succeed(PosthogService, {
    isFeatureEnabled: (name: string, options: EvaluateFeatureFlagOptions) => {
      calls?.push([name, options]);

      return isFeatureEnabled?.() ?? Effect.succeed(true);
    },
  } as unknown as Context.Tag.Service<typeof PosthogService>);

const evaluateOutsideDevelopment = async (options: StubOptions) => {
  vi.stubEnv("APP_ENV", "production");
  vi.resetModules();

  try {
    const [effect, flag] = await Promise.all([import("effect"), import("#circleAgent/flag")]);

    return await effect.Effect.runPromise(
      flag
        .circleAgentEnabled({ orgId: ORG_ID, userId: USER_ID })
        .pipe(effect.Effect.provide(posthogStub(options))),
    );
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
};

describe("circleAgentEnabled", () => {
  it.effect("keeps the agent on in development", () =>
    Effect.gen(function* () {
      const enabled = yield* circleAgentEnabled({ orgId: ORG_ID, userId: USER_ID });

      expect(enabled).toBe(true);
    }).pipe(Effect.provide(posthogStub({ isFeatureEnabled: () => Effect.succeed(false) }))),
  );

  it("follows the flag for the member and their workspace", async () => {
    const calls: FlagCall[] = [];

    const enabled = await evaluateOutsideDevelopment({
      calls,
      isFeatureEnabled: () => Effect.succeed(true),
    });

    expect(enabled).toBe(true);
    expect(calls).toStrictEqual([
      ["circle-agent", { distinctId: USER_ID, groups: { organization: ORG_ID } }],
    ]);
  });

  it("stays off when the flag is off", async () => {
    expect(
      await evaluateOutsideDevelopment({ isFeatureEnabled: () => Effect.succeed(false) }),
    ).toBe(false);
  });

  it("fails closed when the flag cannot be evaluated", async () => {
    expect(
      await evaluateOutsideDevelopment({
        isFeatureEnabled: () =>
          Effect.fail(
            new PosthogError({
              cause: new PosthogFeatureFlagCause({
                originalError: Option.none(),
                message: "PostHog is unreachable",
              }),
            }),
          ),
      }),
    ).toBe(false);
  });
});
