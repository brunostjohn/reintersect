import { describe, expect, it } from "vitest";
import { match as matchInitials } from "./emailInitials";
import { match as matchSeed } from "./emailSeed";

describe("email image parameters", () => {
  it("takes an opaque seed and nothing that reads like a name or an email", () => {
    expect(
      ["cm1a2b3c4d5e6f", "sample-inviter", "user_42", "ada@example.com", "Ada Lovelace", ""].map(
        (param) => matchSeed(param),
      ),
    ).toEqual([true, true, true, false, false, false]);
  });

  it("takes up to four letters of initials, or a dash for none", () => {
    expect(["AL", "É", "李", "-", "ABCDE", "A.", ""].map((param) => matchInitials(param))).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
