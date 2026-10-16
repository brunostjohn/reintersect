import { describe, expect, it } from "@effect/vitest";
import { validateAgainstJsonSchema } from "./jsonSchema";

const schema = {
  type: "object",
  properties: {
    title: { type: "string", minLength: 2 },
    owner: { type: "string" },
    tags: { type: "array", items: { type: "number" } },
  },
  required: ["title", "owner"],
  additionalProperties: false,
};

describe("validateAgainstJsonSchema", () => {
  it("accepts a matching value", () => {
    expect(validateAgainstJsonSchema({ schema, value: { title: "Ship", owner: "x" } })).toEqual([]);
  });

  it("reports leaf issues with a closed problem and a path", () => {
    expect(
      validateAgainstJsonSchema({ schema, value: { title: "S", tags: [1, "two"], extra: true } }),
    ).toEqual([
      { path: ["owner"], problem: "missing", message: expect.any(String) },
      { path: ["title"], problem: "invalid", message: "String is too short (1 < 2)." },
      { path: ["tags", "1"], problem: "mistyped", message: expect.any(String) },
      { path: ["extra"], problem: "unknown", message: "Not allowed" },
    ]);
  });

  it("refuses a reference fan-out schema before running the validator on it", () => {
    const levels = Object.fromEntries(
      Array.from({ length: 8 }, (_, level) => [
        `L${level}`,
        level === 7
          ? { type: "string", minLength: 1 }
          : { allOf: Array.from({ length: 10 }, () => ({ $ref: `#/$defs/L${level + 1}` })) },
      ]),
    );
    const started = performance.now();

    expect(
      validateAgainstJsonSchema({ schema: { $ref: "#/$defs/L0", $defs: levels }, value: "" }),
    ).toEqual([{ path: [], problem: "invalid", message: "The schema could not be used" }]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("reports an unusable schema instead of throwing", () => {
    expect(validateAgainstJsonSchema({ schema: { $ref: "#/missing" }, value: {} })).toEqual([
      { path: [], problem: "invalid", message: "The schema could not be used" },
    ]);
  });
});
