import { describe, expect, it } from "@effect/vitest";
import { Either, Option, Schema } from "effect";
import {
  emailDomainOf,
  NewPersonSchema,
  normalizePersonName,
  PersonDomainSchema,
  PersonEmailSchema,
} from "./person";

describe("normalizePersonName", () => {
  it.each([
    ["  Ada Lovelace ", "ada lovelace"],
    ["“Dana Scully”", "dana scully"],
    ["Fox Mulder's", "fox mulder"],
    ["José  Ñúñez", "jose nunez"],
    ["Dr. O'Brien (Acme)", "dr. obrien acme"],
    ["", ""],
  ])("folds %j to %j", (name, expected) => {
    expect(normalizePersonName(name)).toBe(expected);
  });

  it("caps the folded name at 120 characters", () => {
    expect(normalizePersonName(`${"a".repeat(119)} bcd`)).toBe("a".repeat(119));
  });
});

describe("person field schemas", () => {
  it("lowercases and trims emails and domains", () => {
    expect(Schema.decodeUnknownSync(PersonEmailSchema)("  Dana@Acme.COM ")).toBe("dana@acme.com");
    expect(Schema.decodeUnknownSync(PersonDomainSchema)(" ACME.com")).toBe("acme.com");
  });

  it("rejects values that are not shaped like an email or a domain", () => {
    expect(Either.isLeft(Schema.decodeUnknownEither(PersonEmailSchema)("dana"))).toBe(true);
    expect(Either.isLeft(Schema.decodeUnknownEither(PersonDomainSchema)("acme"))).toBe(true);
  });

  it("requires a non-empty name for a new person", () => {
    expect(Either.isLeft(Schema.decodeUnknownEither(NewPersonSchema)({ name: "   " }))).toBe(true);
    expect(Schema.decodeUnknownSync(NewPersonSchema)({ name: " Dana " })).toStrictEqual({
      name: "Dana",
    });
  });

  it("reads the domain of an email", () => {
    expect(emailDomainOf("dana@acme.com")).toStrictEqual(Option.some("acme.com"));
    expect(emailDomainOf("dana@")).toStrictEqual(Option.none());
  });
});
