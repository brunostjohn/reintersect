import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { MemberProfileNameSchema } from "@/schema/member";

describe("MemberProfileNameSchema", () => {
  it("trims a provided profile name", () => {
    expect(Schema.decodeUnknownEither(MemberProfileNameSchema)("  Ada  ")).toEqual(
      Either.right("Ada"),
    );
  });

  it("rejects a blank profile name before it can be persisted", () => {
    expect(Either.isLeft(Schema.decodeUnknownEither(MemberProfileNameSchema)("   "))).toBe(true);
  });
});
