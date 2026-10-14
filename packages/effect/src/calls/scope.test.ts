import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { dmCallDurationBucket } from "#calls/ring";
import { circleScopeOf, dmPartnerOf, isDmCall, requireCircleScope } from "#calls/scope";
import { CallAccessDeniedError } from "#errors/index";

const circleCall = {
  id: "call_circle",
  teamId: "team_1",
  postId: "post_1",
  dmMemberAId: null,
  dmMemberBId: null,
};
const dmCall = {
  id: "call_dm",
  teamId: null,
  postId: null,
  dmMemberAId: "mem_a",
  dmMemberBId: "mem_b",
};

describe("call scope", () => {
  it("tells a DM call from a circle call", () => {
    expect(isDmCall(dmCall)).toBe(true);
    expect(isDmCall(circleCall)).toBe(false);
    expect(circleScopeOf(circleCall)).toStrictEqual(
      Option.some({ teamId: "team_1", postId: "post_1" }),
    );
    expect(circleScopeOf(dmCall)).toStrictEqual(Option.none());
  });

  it("finds the other person in the pair only for a member of it", () => {
    expect(dmPartnerOf({ call: dmCall, memberId: "mem_a" })).toStrictEqual(Option.some("mem_b"));
    expect(dmPartnerOf({ call: dmCall, memberId: "mem_b" })).toStrictEqual(Option.some("mem_a"));
    expect(dmPartnerOf({ call: dmCall, memberId: "mem_c" })).toStrictEqual(Option.none());
    expect(dmPartnerOf({ call: circleCall, memberId: "mem_a" })).toStrictEqual(Option.none());
  });

  it.effect("refuses circle-only work on a DM call", () =>
    Effect.gen(function* () {
      expect(yield* requireCircleScope(circleCall)).toStrictEqual({
        teamId: "team_1",
        postId: "post_1",
      });
      expect(yield* requireCircleScope(dmCall).pipe(Effect.exit)).toStrictEqual(
        Exit.fail(new CallAccessDeniedError({ callId: "call_dm", reason: "notAllowed" })),
      );
    }),
  );
});

describe("dmCallDurationBucket", () => {
  it("buckets a call's length into closed categories", () => {
    expect(dmCallDurationBucket(0)).toBe("under_1m");
    expect(dmCallDurationBucket(59)).toBe("under_1m");
    expect(dmCallDurationBucket(60)).toBe("1m_to_5m");
    expect(dmCallDurationBucket(899)).toBe("5m_to_15m");
    expect(dmCallDurationBucket(1800)).toBe("30m_to_60m");
    expect(dmCallDurationBucket(3600)).toBe("over_60m");
  });
});
