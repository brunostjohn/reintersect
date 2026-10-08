import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Random } from "effect";
import {
  generateInviteCode,
  normalizeInviteCode,
  REFERRAL_CODE_MAX_USES,
} from "#workspaceAccess/inviteCode";

const GENERATED_CODE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/u;

describe("normalizeInviteCode", () => {
  it("uppercases a lowercase code", () => {
    expect(normalizeInviteCode("k7qf2mxp")).toStrictEqual(Option.some("K7QF2MXP"));
  });

  it("strips dashes and spaces", () => {
    expect(normalizeInviteCode(" k7qf-2mxp ")).toStrictEqual(Option.some("K7QF2MXP"));
    expect(normalizeInviteCode("K7QF 2MXP")).toStrictEqual(Option.some("K7QF2MXP"));
  });

  it("strips punctuation and characters outside A-Z and 0-9", () => {
    expect(normalizeInviteCode("k7qf_2mxp!")).toStrictEqual(Option.some("K7QF2MXP"));
    expect(normalizeInviteCode("k7qfé2mxp")).toStrictEqual(Option.some("K7QF2MXP"));
  });

  it("keeps digits and letters the generator never draws", () => {
    expect(normalizeInviteCode("io01")).toStrictEqual(Option.some("IO01"));
  });

  it("accepts codes of four and thirty-two characters", () => {
    expect(normalizeInviteCode("ab-cd")).toStrictEqual(Option.some("ABCD"));
    expect(normalizeInviteCode("a".repeat(32))).toStrictEqual(Option.some("A".repeat(32)));
  });

  it("rejects a code shorter than four characters once stripped", () => {
    expect(normalizeInviteCode("")).toStrictEqual(Option.none());
    expect(normalizeInviteCode("----")).toStrictEqual(Option.none());
    expect(normalizeInviteCode("a-b-c")).toStrictEqual(Option.none());
  });

  it("rejects a code longer than thirty-two characters", () => {
    expect(normalizeInviteCode("a".repeat(33))).toStrictEqual(Option.none());
  });
});

describe("generateInviteCode", () => {
  it.effect("draws eight characters from the unambiguous alphabet", () =>
    Effect.gen(function* () {
      const codes = yield* Effect.replicateEffect(generateInviteCode, 200);

      for (const code of codes) {
        expect(code).toMatch(GENERATED_CODE);
      }
    }),
  );

  it.effect("maps draws onto both ends of the alphabet", () =>
    Effect.gen(function* () {
      const code = yield* generateInviteCode.pipe(Effect.withRandom(Random.fixed([0, 30])));

      expect(code).toBe("2Z2Z2Z2Z");
    }),
  );

  it.effect("is deterministic under a seeded Random", () =>
    Effect.gen(function* () {
      const first = yield* generateInviteCode.pipe(Effect.withRandom(Random.make("seed")));
      const second = yield* generateInviteCode.pipe(Effect.withRandom(Random.make("seed")));

      expect(first).toBe(second);
      expect(first).toMatch(GENERATED_CODE);
    }),
  );

  it.effect("produces codes that normalize to themselves", () =>
    Effect.gen(function* () {
      const code = yield* generateInviteCode;

      expect(normalizeInviteCode(code)).toStrictEqual(Option.some(code));
    }),
  );
});

describe("REFERRAL_CODE_MAX_USES", () => {
  it("gives each workspace three referrals", () => {
    expect(REFERRAL_CODE_MAX_USES).toBe(3);
  });
});
