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
import { ConfigProvider, Effect, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import {
  AGENT_MEMORY_FLAG,
  evaluateOrganizationFlag,
  MemoryFeatureGateOverride,
  memoryEnabled,
} from "#memory/flag";

const ORGANIZATION_ID = "organization-1";
const OWNER_USER_ID = "user-owner";
const ACTING_USER_ID = "user-1";

type FlagCall = readonly [name: string, options: EvaluateFeatureFlagOptions];

interface StubOptions {
  readonly calls?: FlagCall[];
  readonly isFeatureEnabled?: (
    name: string,
    options: EvaluateFeatureFlagOptions,
  ) => Effect.Effect<boolean, Error>;
  readonly owner?: { readonly userId: string } | null;
  readonly organizationReads?: string[];
  readonly organizationMetadata?: string | null;
}

const stubLayer = ({
  calls,
  isFeatureEnabled,
  owner = { userId: OWNER_USER_ID },
  organizationReads,
  organizationMetadata = null,
}: StubOptions) =>
  Layer.mergeAll(
    Layer.succeed(PosthogService, {
      isFeatureEnabled: (name: string, options: EvaluateFeatureFlagOptions) => {
        calls?.push([name, options]);

        return isFeatureEnabled?.(name, options) ?? Effect.succeed(true);
      },
    } as never),
    Layer.succeed(PrismaService, {
      member: { findFirst: () => Effect.succeed(owner) },
      organization: {
        findUnique: ({ where }: { readonly where: { readonly id: string } }) => {
          organizationReads?.push(where.id);

          return Effect.succeed({ metadata: organizationMetadata });
        },
      },
      user: { findUnique: () => Effect.succeed({ email: "bruno@reintersect.com" }) },
    } as never),
  );

const underPlaywright = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]])),
);

const CHAT_FLAGS = [CIRCLE_CHAT_FLAG, CIRCLE_CHAT_NOTIFICATIONS_FLAG] as const;

const WORKER_ON = Schema.encodeSync(E2eFlagSwitchSchema)({
  e2eFlagsOff: [],
  e2eWorkerFlagsOn: CHAT_FLAGS,
});

const evaluateOutsideDevelopment = async (
  options: StubOptions & { readonly userId?: string; readonly overrideFeatureGates?: boolean },
) => {
  vi.stubEnv("APP_ENV", "production");
  vi.resetModules();

  try {
    const [effect, flag] = await Promise.all([import("effect"), import("#memory/flag")]);

    return await effect.Effect.runPromise(
      flag
        .memoryEnabled({ organizationId: ORGANIZATION_ID, userId: options.userId })
        .pipe(
          effect.Effect.locally(
            flag.MemoryFeatureGateOverride,
            options.overrideFeatureGates ?? false,
          ),
          effect.Effect.provide(stubLayer(options)),
        ),
    );
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
};

describe("memoryEnabled", () => {
  it.effect("keeps the whole memory system on in development", () =>
    Effect.gen(function* () {
      const enabled = yield* memoryEnabled({
        organizationId: ORGANIZATION_ID,
        userId: ACTING_USER_ID,
      });

      expect(enabled).toBe(true);
    }).pipe(Effect.provide(stubLayer({ isFeatureEnabled: () => Effect.succeed(false) }))),
  );

  it.effect("stays off under Playwright so no E2E run bills a memory generation", () =>
    Effect.gen(function* () {
      const enabled = yield* memoryEnabled({
        organizationId: ORGANIZATION_ID,
        userId: ACTING_USER_ID,
      });

      expect(enabled).toBe(false);
    }).pipe(
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
      Effect.locally(MemoryFeatureGateOverride, true),
      Effect.provide(stubLayer({ isFeatureEnabled: () => Effect.succeed(true) })),
    ),
  );

  it.effect("keeps memory off under Playwright in a workspace whose chat jobs are on", () =>
    Effect.gen(function* () {
      const organizationReads: string[] = [];

      const enabled = yield* memoryEnabled({ organizationId: ORGANIZATION_ID }).pipe(
        underPlaywright,
        Effect.provide(stubLayer({ organizationReads, organizationMetadata: WORKER_ON })),
      );

      expect(enabled).toBe(false);
      expect(organizationReads).toStrictEqual([]);
    }),
  );

  it("can override a disabled flag for one run without changing the next evaluation", async () => {
    const options = { isFeatureEnabled: () => Effect.succeed(false), userId: ACTING_USER_ID };

    expect(await evaluateOutsideDevelopment({ ...options, overrideFeatureGates: true })).toBe(true);
    expect(await evaluateOutsideDevelopment(options)).toBe(false);
  });

  it("stays off when the flag is disabled for the person", async () => {
    expect(
      await evaluateOutsideDevelopment({
        isFeatureEnabled: () => Effect.succeed(false),
        userId: ACTING_USER_ID,
      }),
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
        userId: ACTING_USER_ID,
      }),
    ).toBe(false);
  });

  it("evaluates one flag for the acting person and their email", async () => {
    const calls: FlagCall[] = [];

    const enabled = await evaluateOutsideDevelopment({ calls, userId: ACTING_USER_ID });

    expect(enabled).toBe(true);
    expect(calls).toStrictEqual([
      [
        AGENT_MEMORY_FLAG,
        {
          distinctId: ACTING_USER_ID,
          groups: { organization: ORGANIZATION_ID },
          personProperties: { email: "bruno@reintersect.com" },
        },
      ],
    ]);
  });

  it("falls back to the workspace owner when no person is acting", async () => {
    const calls: FlagCall[] = [];

    await evaluateOutsideDevelopment({ calls });

    expect(calls.map(([, options]) => options.distinctId)).toStrictEqual([OWNER_USER_ID]);
  });

  it("stays off for a workspace with no active owner", async () => {
    expect(await evaluateOutsideDevelopment({ owner: null })).toBe(false);
  });
});

describe("evaluateOrganizationFlag under Playwright", () => {
  const chatFlagsFor = (organizationMetadata: string | null) =>
    Effect.forEach(CHAT_FLAGS, (flag) =>
      evaluateOrganizationFlag({ flag, organizationId: ORGANIZATION_ID }),
    ).pipe(underPlaywright, Effect.provide(stubLayer({ organizationMetadata })));

  it.effect("turns the chat flags on for a workspace that opted its chat jobs in", () =>
    Effect.gen(function* () {
      const calls: FlagCall[] = [];
      const organizationReads: string[] = [];

      const enabled = yield* Effect.forEach(CHAT_FLAGS, (flag) =>
        evaluateOrganizationFlag({ flag, organizationId: ORGANIZATION_ID }),
      ).pipe(
        underPlaywright,
        Effect.provide(stubLayer({ calls, organizationReads, organizationMetadata: WORKER_ON })),
      );

      expect(enabled).toStrictEqual([true, true]);
      expect(organizationReads).toStrictEqual([ORGANIZATION_ID, ORGANIZATION_ID]);
      expect(calls).toStrictEqual([]);
    }),
  );

  it.effect("turns on only the flags the workspace opted in", () =>
    Effect.gen(function* () {
      const metadata = yield* Schema.encode(E2eFlagSwitchSchema)({
        e2eFlagsOff: [],
        e2eWorkerFlagsOn: [CIRCLE_CHAT_FLAG],
      });
      const enabled = yield* chatFlagsFor(metadata);

      expect(enabled).toStrictEqual([true, false]);
    }),
  );

  it.effect("keeps a flag off in a workspace switched off, whatever else it opted in", () =>
    Effect.gen(function* () {
      const metadata = yield* Schema.encode(E2eFlagSwitchSchema)({
        e2eFlagsOff: [CIRCLE_CHAT_NOTIFICATIONS_FLAG],
        e2eWorkerFlagsOn: CHAT_FLAGS,
      });
      const enabled = yield* chatFlagsFor(metadata);

      expect(enabled).toStrictEqual([true, false]);
    }),
  );

  it.effect(
    "leaves chat jobs off for a workspace that did not opt in, even with the override",
    () =>
      Effect.gen(function* () {
        const enabled = yield* Effect.forEach(
          [null, "", "{not-json}", JSON.stringify({ plan: "cartographer" })],
          (organizationMetadata) =>
            evaluateOrganizationFlag({
              flag: CIRCLE_CHAT_FLAG,
              organizationId: ORGANIZATION_ID,
            }).pipe(Effect.provide(stubLayer({ organizationMetadata }))),
        ).pipe(underPlaywright, Effect.locally(MemoryFeatureGateOverride, true));

        expect(enabled).toStrictEqual([false, false, false, false]);
      }),
  );
});
