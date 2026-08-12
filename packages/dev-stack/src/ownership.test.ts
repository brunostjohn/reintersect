import type { StackRuntime } from "#types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { createStackLease } from "#identity";
import { ownershipToken, ownershipTokenPid } from "#ownership";

const runtime: StackRuntime = {
  cwd: "/tmp/feature-123",
  environment: {},
  pid: 4242,
  stateDirectory: "/tmp/rei-ownership-state",
};

const lease = createStackLease({
  createdAt: 1,
  ownerPid: runtime.pid,
  slot: 0,
  worktreePath: runtime.cwd,
});

describe("ownership tokens", () => {
  it.effect("round-trips the minting pid through a digit-heavy slug", () =>
    Effect.gen(function* () {
      const token = yield* ownershipToken(runtime, lease);

      expect(token.startsWith(`${lease.slug}-`)).toBe(true);
      expect(ownershipTokenPid(token)).toStrictEqual(Option.some(runtime.pid));
    }),
  );

  it("returns none for a token without a pid suffix", () => {
    expect(Option.isNone(ownershipTokenPid("no-numeric-suffix"))).toBe(true);
  });
});
