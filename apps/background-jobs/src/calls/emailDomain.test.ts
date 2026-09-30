import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { companyEmailDomain } from "./emailDomain";

describe("companyEmailDomain", () => {
  it("returns the lowercased domain of a company address", () => {
    expect(companyEmailDomain("  Lena.Brandt@Northwind-Freight.com ")).toEqual(
      Option.some("northwind-freight.com"),
    );
  });

  it("ignores free email providers and malformed addresses", () => {
    expect(
      ["sam@gmail.com", "jo@outlook.com", "not-an-email", "a@b@c.com", "x@localhost"].map(
        companyEmailDomain,
      ),
    ).toEqual([Option.none(), Option.none(), Option.none(), Option.none(), Option.none()]);
  });
});
