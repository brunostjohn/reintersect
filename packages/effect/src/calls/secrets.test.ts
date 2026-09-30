import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import {
  encodeGuestCredential,
  generateGuestSecret,
  generateShareToken,
  hashSecret,
  parseGuestCredential,
  timingSafeEqualHex,
} from "#calls/secrets";

describe("call secrets", () => {
  it.effect("generates distinct 32-byte base64url tokens", () =>
    Effect.gen(function* () {
      const first = yield* generateShareToken;
      const second = yield* generateGuestSecret;

      expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(second).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(first).not.toBe(second);
    }),
  );

  it.effect("encodes and parses a guest credential", () =>
    Effect.gen(function* () {
      const secret = yield* generateGuestSecret;
      const header = encodeGuestCredential({ participantId: "ckparticipant1", secret });

      expect(parseGuestCredential(header)).toStrictEqual(
        Option.some({ participantId: "ckparticipant1", secret }),
      );
      expect(parseGuestCredential(` ${header} `)).toStrictEqual(
        Option.some({ participantId: "ckparticipant1", secret }),
      );
    }),
  );

  it("rejects malformed guest credentials", () => {
    expect(parseGuestCredential("")).toStrictEqual(Option.none());
    expect(parseGuestCredential("ckparticipant1")).toStrictEqual(Option.none());
    expect(parseGuestCredential("ckparticipant1.short")).toStrictEqual(Option.none());
    expect(parseGuestCredential(`a.b.${"x".repeat(43)}`)).toStrictEqual(Option.none());
  });

  it("compares hex digests in constant time and rejects mismatches", () => {
    const digest = hashSecret("secret");

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(timingSafeEqualHex(digest, hashSecret("secret"))).toBe(true);
    expect(timingSafeEqualHex(digest, hashSecret("other"))).toBe(false);
    expect(timingSafeEqualHex(digest, digest.slice(2))).toBe(false);
    expect(timingSafeEqualHex(`zz${digest.slice(2)}`, `zz${digest.slice(2)}`)).toBe(false);
  });
});
