import type { EvaluateFeatureFlagOptions } from "@reintersect/effect/services/posthog";
import { describe, expect, it } from "@effect/vitest";
import { PosthogError, PosthogFeatureFlagCause } from "@reintersect/effect/errors";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { type Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { passportEnabled } from "./flag";

const ORG_ID = "org_1";
const USER_ID = "user_1";
const EMAIL = "owner@example.com";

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
    const [effect, flag] = await Promise.all([import("effect"), import("./flag")]);

    return await effect.Effect.runPromise(
      flag
        .passportEnabled({ org: { id: ORG_ID }, user: { id: USER_ID, email: EMAIL } })
        .pipe(effect.Effect.provide(posthogStub(options))),
    );
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
};

describe("passportEnabled", () => {
  it.effect("keeps the passport on in development", () =>
    Effect.gen(function* () {
      const enabled = yield* passportEnabled({
        org: { id: ORG_ID },
        user: { id: USER_ID, email: EMAIL },
      });

      expect(enabled).toBe(true);
    }).pipe(Effect.provide(posthogStub({ isFeatureEnabled: () => Effect.succeed(false) }))),
  );

  it("asks PostHog for the person and their workspace outside development", async () => {
    const calls: FlagCall[] = [];

    const enabled = await evaluateOutsideDevelopment({
      calls,
      isFeatureEnabled: () => Effect.succeed(false),
    });

    expect(enabled).toBe(false);
    expect(calls).toStrictEqual([
      [
        "passport",
        {
          distinctId: USER_ID,
          groups: { organization: ORG_ID },
          personProperties: { email: EMAIL },
        },
      ],
    ]);
  });

  it("turns the passport on when the flag is on", async () => {
    expect(await evaluateOutsideDevelopment({ isFeatureEnabled: () => Effect.succeed(true) })).toBe(
      true,
    );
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
