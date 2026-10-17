import type { Passport } from "#schema/passport";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { buildScopedKey } from "@reintersect/effect/services/redis";
import { PosthogTestLayer, RedisTestLayer, runRedisCommand } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { passportEligibilityFor, passportFor } from "./access";
import { PassportUnavailableError } from "./errors";
import { PASSPORT_FIXTURE, PASSPORT_VIEWER } from "./testFixtures";

const state = vi.hoisted(() => ({
  enabled: true,
  computations: 0,
  computation: undefined as unknown as Option.Option<Passport>,
}));

vi.mock("./flag", async () => {
  const effect = await import("effect");

  return { passportEnabled: () => effect.Effect.sync(() => state.enabled) };
});

vi.mock("./compute", async () => {
  const effect = await import("effect");

  return {
    computePassport: () =>
      effect.Effect.sync(() => {
        state.computations += 1;

        return state.computation;
      }),
  };
});

const PASSPORT_KEY = `${buildScopedKey("reintersect::{passport}::v1")}::${PASSPORT_VIEWER.org.id}::${PASSPORT_VIEWER.member.id}`;
const VERDICT_KEY = `${buildScopedKey("reintersect::{passportEligible}::v1")}::${PASSPORT_VIEWER.org.id}::${PASSPORT_VIEWER.member.id}`;

const mockedComputeServices = Layer.mergeAll(
  PosthogTestLayer,
  Layer.succeed(AgentMemory, {} as unknown as AgentMemory),
  Layer.succeed(PrismaService, {} as unknown as PrismaService),
);

const testLayer = Layer.mergeAll(RedisTestLayer, mockedComputeServices);

const ttlOf = (key: string) => runRedisCommand((redis) => redis.ttl(key));

beforeEach(() => {
  state.enabled = true;
  state.computations = 0;
  state.computation = Option.some(PASSPORT_FIXTURE);
});

describe("passport access", () => {
  it.effect(
    "hides the passport and reports ineligible while the flag is off",
    Effect.fn(function* () {
      state.enabled = false;

      const exit = yield* Effect.exit(passportFor(PASSPORT_VIEWER));
      const eligibility = yield* passportEligibilityFor(PASSPORT_VIEWER);

      expect(exit).toStrictEqual(Exit.fail(new PassportUnavailableError({ reason: "disabled" })));
      expect(eligibility).toStrictEqual({ eligible: false });
      expect(state.computations).toBe(0);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "serves a computed passport, then answers from the cache",
    Effect.fn(function* () {
      const first = yield* passportFor(PASSPORT_VIEWER);
      const second = yield* passportFor(PASSPORT_VIEWER);
      const eligibility = yield* passportEligibilityFor(PASSPORT_VIEWER);

      expect(first).toStrictEqual(PASSPORT_FIXTURE);
      expect(second).toStrictEqual(PASSPORT_FIXTURE);
      expect(eligibility).toStrictEqual({ eligible: true });
      expect(state.computations).toBe(1);
      expect(yield* ttlOf(PASSPORT_KEY)).toBeGreaterThan(590);
      expect(yield* ttlOf(VERDICT_KEY)).toBeGreaterThan(86_390);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "turns an ineligible member away and remembers it for two minutes",
    Effect.fn(function* () {
      state.computation = Option.none();

      const exit = yield* Effect.exit(passportFor(PASSPORT_VIEWER));
      const eligibility = yield* passportEligibilityFor(PASSPORT_VIEWER);

      expect(exit).toStrictEqual(
        Exit.fail(new PassportUnavailableError({ reason: "not_eligible" })),
      );
      expect(eligibility).toStrictEqual({ eligible: false });
      expect(state.computations).toBe(1);
      expect(yield* ttlOf(VERDICT_KEY)).toBeGreaterThan(110);
      expect(yield* ttlOf(VERDICT_KEY)).toBeLessThanOrEqual(120);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "computes eligibility once, then answers from the cached verdict",
    Effect.fn(function* () {
      const computed = yield* passportEligibilityFor(PASSPORT_VIEWER);
      const cached = yield* passportEligibilityFor(PASSPORT_VIEWER);

      expect(computed).toStrictEqual({ eligible: true });
      expect(cached).toStrictEqual({ eligible: true });
      expect(state.computations).toBe(1);
    }, Effect.provide(testLayer)),
  );
});
