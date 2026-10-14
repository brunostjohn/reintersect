import { describe, expect, it } from "vitest";
import { dmCallPartner, isPairCall, otherPairMemberId } from "./dmCallPartner";

const PAIR = { dmMemberAId: "member-ada", dmMemberBId: "member-sam" };

const CIRCLE = { dmMemberAId: null, dmMemberBId: null };

describe("isPairCall", () => {
  it("accepts either side of the pair", () => {
    expect(isPairCall(PAIR, "member-ada")).toBe(true);
    expect(isPairCall(PAIR, "member-sam")).toBe(true);
  });

  it("refuses someone outside the pair and a circle call", () => {
    expect(isPairCall(PAIR, "member-noor")).toBe(false);
    expect(isPairCall(CIRCLE, "member-ada")).toBe(false);
  });
});

describe("otherPairMemberId", () => {
  it("returns the other side for the viewer", () => {
    expect(otherPairMemberId(PAIR, "member-ada")).toBe("member-sam");
    expect(otherPairMemberId(PAIR, "member-sam")).toBe("member-ada");
  });

  it("has no partner for a circle call", () => {
    expect(otherPairMemberId(CIRCLE, "member-ada")).toBeNull();
  });
});

describe("dmCallPartner", () => {
  it("names the partner from their profile", () => {
    expect(
      dmCallPartner("member-sam", { firstName: "Sam", lastName: "Okafor", name: "Sam Okafor" }),
    ).toStrictEqual({
      memberId: "member-sam",
      name: "Sam Okafor",
      user: { firstName: "Sam", lastName: "Okafor", name: "Sam Okafor" },
    });
  });

  it("keeps a missing profile as null", () => {
    expect(dmCallPartner("member-sam", undefined).user).toBeNull();
  });
});
