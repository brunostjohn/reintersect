import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { beforeEach, vi } from "vitest";
import { appBuilderEnabled } from "./access";

const flags = vi.hoisted(() => ({ harnesses: true, integrations: true, harnessChecks: 0 }));

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/effect/services")>();
  const effect = await import("effect");

  return {
    ...actual,
    agentHarnessesEnabled: () =>
      effect.Effect.sync(() => {
        flags.harnessChecks += 1;

        return flags.harnesses;
      }),
  };
});

vi.mock("#memory/flag", async () => {
  const effect = await import("effect");

  return { evaluateOrganizationFlag: () => effect.Effect.sync(() => flags.integrations) };
});

const USER = { memberId: "member-1", userId: "user-1", orgId: "org-1" };

const ServiceStubs = Layer.mergeAll(
  Layer.succeed(PosthogService, {} as never),
  Layer.succeed(PrismaService, {} as never),
);

beforeEach(() => {
  flags.harnesses = true;
  flags.integrations = true;
  flags.harnessChecks = 0;
});

describe("appBuilderEnabled", () => {
  it.effect("lets Claude Code and Codex build only with the harnesses and integrations flags", () =>
    Effect.gen(function* () {
      const both = yield* appBuilderEnabled({
        user: USER,
        agentKind: "codex",
        codingSandbox: true,
      });

      flags.harnesses = false;

      const withoutHarnesses = yield* appBuilderEnabled({
        user: USER,
        agentKind: "claudeCode",
        codingSandbox: true,
      });

      flags.harnesses = true;
      flags.integrations = false;

      const withoutIntegrations = yield* appBuilderEnabled({
        user: USER,
        agentKind: "claudeCode",
        codingSandbox: true,
      });

      expect([both, withoutHarnesses, withoutIntegrations]).toEqual([true, false, false]);
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("lets the own agent build in a coding turn without the harnesses flag", () =>
    Effect.gen(function* () {
      flags.harnesses = false;

      const enabled = yield* appBuilderEnabled({
        user: USER,
        agentKind: "reintersect",
        codingSandbox: true,
      });

      expect(enabled).toBe(true);
      expect(flags.harnessChecks).toBe(0);
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("keeps the own agent out without a coding sandbox or the integrations flag", () =>
    Effect.gen(function* () {
      const noSandbox = yield* appBuilderEnabled({
        user: USER,
        agentKind: "reintersect",
        codingSandbox: false,
      });

      flags.integrations = false;

      const noIntegrations = yield* appBuilderEnabled({
        user: USER,
        agentKind: "reintersect",
        codingSandbox: true,
      });

      expect([noSandbox, noIntegrations]).toEqual([false, false]);
    }).pipe(Effect.provide(ServiceStubs)),
  );
});
