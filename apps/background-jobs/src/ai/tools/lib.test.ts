import { describe, expect, it } from "vitest";
import { formatDisplayName } from "./lib";

describe("formatDisplayName", () => {
  it("prefers canonical names while preserving a null empty-name contract", () => {
    expect(
      formatDisplayName({ firstName: "Ada", lastName: "Lovelace", name: "Countess Lovelace" }),
    ).toBe("Countess Lovelace");
    expect(formatDisplayName({ firstName: "Ada", lastName: "Lovelace", name: "" })).toBe(
      "Ada Lovelace",
    );
    expect(formatDisplayName({ firstName: null, lastName: null, name: null })).toBeNull();
  });
});
