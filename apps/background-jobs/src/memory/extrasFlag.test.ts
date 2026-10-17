import type { EvaluateFeatureFlagOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { ConfigProvider, Effect, Layer } from "effect";
import { vi } from "vitest";
import { MEMORY_EXTRAS_FLAG, memoryExtrasEnabled } from "#memory/extrasFlag";
import { AGENT_MEMORY_FLAG } from "#memory/flag";

const ORGANIZATION_ID = "organization-1";
const ACTING_USER_ID = "user-1";

type FlagCall = readonly [name: string, options: EvaluateFeatureFlagOptions];

const stubLayer = (calls: FlagCall[], answer: (name: string) => boolean = () => true) =>
  Layer.mergeAll(
    Layer.succeed(PosthogService, {
      isFeatureEnabled: (name: string, options: EvaluateFeatureFlagOptions) => {
        calls.push([name, options]);

        return Effect.succeed(answer(name));
      },
    } as never),
    Layer.succeed(PrismaService, {
      user: { findUnique: () => Effect.succeed({ email: "bruno@reintersect.com" }) },
    } as never),
  );

describe("memoryExtrasEnabled", () => {
  it("evaluates the memory extras flag for the acting person and their email", async () => {
    const calls: FlagCall[] = [];

    vi.stubEnv("APP_ENV", "production");
    vi.resetModules();

    try {
      const [effect, extras] = await Promise.all([import("effect"), import("#memory/extrasFlag")]);
      const enabled = await effect.Effect.runPromise(
        extras
          .memoryExtrasEnabled({ organizationId: ORGANIZATION_ID, userId: ACTING_USER_ID })
          .pipe(effect.Effect.provide(stubLayer(calls))),
      );

      expect(enabled).toBe(true);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }

    expect(calls).toStrictEqual([
      [
        MEMORY_EXTRAS_FLAG,
        {
          distinctId: ACTING_USER_ID,
          groups: { organization: ORGANIZATION_ID },
          personProperties: { email: "bruno@reintersect.com" },
        },
      ],
    ]);
    expect(MEMORY_EXTRAS_FLAG).toBe("memoryExtras");
  });

  it.effect("stays off under Playwright so no E2E run bills an extras generation", () =>
    Effect.gen(function* () {
      const calls: FlagCall[] = [];

      const enabled = yield* memoryExtrasEnabled({
        organizationId: ORGANIZATION_ID,
        userId: ACTING_USER_ID,
      }).pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
        Effect.provide(stubLayer(calls)),
      );

      expect(enabled).toBe(false);
      expect(calls).toStrictEqual([]);
    }),
  );
});

describe("memoryExtrasOn", () => {
  it("checks memory first and stops at the first flag that is off", async () => {
    const calls: FlagCall[] = [];

    vi.stubEnv("APP_ENV", "production");
    vi.resetModules();

    try {
      const [effect, extras] = await Promise.all([import("effect"), import("#memory/extrasFlag")]);
      const enabled = await effect.Effect.runPromise(
        extras
          .memoryExtrasOn({
            job: "test-job",
            organizationId: ORGANIZATION_ID,
            userId: ACTING_USER_ID,
          })
          .pipe(effect.Effect.provide(stubLayer(calls, (name) => name !== AGENT_MEMORY_FLAG))),
      );

      expect(enabled).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }

    expect(calls.map(([name]) => name)).toStrictEqual([AGENT_MEMORY_FLAG]);
  });
});
