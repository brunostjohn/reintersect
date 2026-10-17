import type { EvaluateFeatureFlagOptions } from "@reintersect/effect/services/posthog";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogError, PosthogFeatureFlagCause } from "@reintersect/effect/errors";
import {
  CIRCLE_CHAT_FLAG,
  CIRCLE_CHAT_NOTIFICATIONS_FLAG,
  E2eFlagSwitchSchema,
} from "@reintersect/effect/schema";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { Cause, ConfigProvider, type Context, Effect, Exit, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import { CircleChatFlagCache, circleChatEnabled } from "#circleChat/flag";

const ORG_ID = "org_1";
const USER_ID = "user_1";

type FlagCall = readonly [name: string, options: EvaluateFeatureFlagOptions];

interface StubOptions {
  readonly calls?: FlagCall[];
  readonly isFeatureEnabled?: () => Effect.Effect<boolean, PosthogError>;
}

const posthogStub = ({ calls, isFeatureEnabled }: StubOptions) =>
  Layer.succeed(PosthogService, {
    isFeatureEnabled: (name: string, options: EvaluateFeatureFlagOptions) => {
      calls?.push([name, options]);

      return isFeatureEnabled?.() ?? Effect.succeed(true);
    },
  } as unknown as Context.Tag.Service<typeof PosthogService>);

const organizationStub = (metadata: string | null) =>
  Layer.succeed(PrismaService, {
    organization: { findUnique: () => Effect.succeed({ metadata }) },
  } as unknown as Context.Tag.Service<typeof PrismaService>);

const underPlaywright = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]])),
);

const evaluateOutsideDevelopment = async (
  options: StubOptions,
  sessions: ReadonlyArray<{ readonly orgId: string; readonly userId: string }> = [
    { orgId: ORG_ID, userId: USER_ID },
  ],
) => {
  vi.stubEnv("APP_ENV", "production");
  vi.resetModules();

  try {
    const [effect, flag] = await Promise.all([import("effect"), import("#circleChat/flag")]);

    return await effect.Effect.runPromise(
      effect.Effect.forEach(sessions, (session) => flag.circleChatEnabled(session)).pipe(
        effect.Effect.provide(
          flag.CircleChatFlagCache.Default.pipe(effect.Layer.provideMerge(posthogStub(options))),
        ),
      ),
    );
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
};

describe("circleChatEnabled", () => {
  it.effect("keeps circle chat on in development", () =>
    Effect.gen(function* () {
      const enabled = yield* circleChatEnabled({ orgId: ORG_ID, userId: USER_ID });

      expect(enabled).toBe(true);
    }).pipe(
      Effect.provide(
        CircleChatFlagCache.Default.pipe(
          Layer.provideMerge(posthogStub({ isFeatureEnabled: () => Effect.succeed(false) })),
        ),
      ),
    ),
  );

  it.effect("stays on under Playwright unless the workspace is switched off", () =>
    Effect.gen(function* () {
      const calls: FlagCall[] = [];
      const switches = [
        null,
        "{not-json}",
        yield* Schema.encode(E2eFlagSwitchSchema)({
          e2eFlagsOff: [CIRCLE_CHAT_NOTIFICATIONS_FLAG],
          e2eWorkerFlagsOn: [],
        }),
        yield* Schema.encode(E2eFlagSwitchSchema)({
          e2eFlagsOff: [CIRCLE_CHAT_FLAG],
          e2eWorkerFlagsOn: [CIRCLE_CHAT_FLAG],
        }),
      ];

      const enabled = yield* Effect.forEach(switches, (metadata) =>
        circleChatEnabled({ orgId: ORG_ID, userId: USER_ID }).pipe(
          Effect.provide(organizationStub(metadata)),
        ),
      ).pipe(
        underPlaywright,
        Effect.provide(
          CircleChatFlagCache.Default.pipe(Layer.provideMerge(posthogStub({ calls }))),
        ),
      );

      expect(enabled).toStrictEqual([true, true, true, false]);
      expect(calls).toStrictEqual([]);
    }),
  );

  it.effect("refuses to answer under Playwright when the switch cannot be read", () =>
    Effect.gen(function* () {
      const exit = yield* circleChatEnabled({ orgId: ORG_ID, userId: USER_ID }).pipe(
        underPlaywright,
        Effect.exit,
      );

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
    }).pipe(Effect.provide(CircleChatFlagCache.Default.pipe(Layer.provideMerge(posthogStub({}))))),
  );

  it("follows the flag for the member and their workspace", async () => {
    const calls: FlagCall[] = [];

    const enabled = await evaluateOutsideDevelopment({
      calls,
      isFeatureEnabled: () => Effect.succeed(true),
    });

    expect(enabled).toStrictEqual([true]);
    expect(calls).toStrictEqual([
      ["circle-chat", { distinctId: USER_ID, groups: { organization: ORG_ID } }],
    ]);
  });

  it("stays off when the flag is off", async () => {
    expect(
      await evaluateOutsideDevelopment({ isFeatureEnabled: () => Effect.succeed(false) }),
    ).toStrictEqual([false]);
  });

  it("asks PostHog once per workspace while the cached answer is fresh", async () => {
    const calls: FlagCall[] = [];

    const enabled = await evaluateOutsideDevelopment({ calls }, [
      { orgId: ORG_ID, userId: USER_ID },
      { orgId: ORG_ID, userId: "user_2" },
      { orgId: "org_2", userId: USER_ID },
    ]);

    expect(enabled).toStrictEqual([true, true, true]);
    expect(calls.map(([, options]) => options.groups)).toStrictEqual([
      { organization: ORG_ID },
      { organization: "org_2" },
    ]);
  });

  it("does not cache a failed evaluation", async () => {
    const calls: FlagCall[] = [];
    const answers = [
      Effect.fail(
        new PosthogError({
          cause: new PosthogFeatureFlagCause({
            originalError: Option.none(),
            message: "PostHog is unreachable",
          }),
        }),
      ),
      Effect.succeed(true),
    ];

    const enabled = await evaluateOutsideDevelopment(
      { calls, isFeatureEnabled: () => answers[calls.length - 1] ?? Effect.succeed(true) },
      [
        { orgId: ORG_ID, userId: USER_ID },
        { orgId: ORG_ID, userId: USER_ID },
      ],
    );

    expect(enabled).toStrictEqual([false, true]);
    expect(calls).toHaveLength(2);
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
    ).toStrictEqual([false]);
  });
});
