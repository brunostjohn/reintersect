import { Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import { measureReintersectAppJsonSchema } from "./jsonSchemaMeasure";
import { REINTERSECT_APP_JSON_SCHEMA_BUDGET } from "./manifestJsonSchema";

const complexity = (schema: unknown) =>
  Option.getOrNull(
    Either.getLeft(measureReintersectAppJsonSchema(schema, REINTERSECT_APP_JSON_SCHEMA_BUDGET)),
  );

const refs = (target: string, count: number) =>
  Array.from({ length: count }, () => ({ $ref: `#/$defs/${target}` }));

const fanOutBomb = {
  type: "object",
  properties: Object.fromEntries(
    Array.from({ length: 10 }, (_, index) => [`p${index}`, { $ref: "#/$defs/L0" }]),
  ),
  $defs: Object.fromEntries(
    Array.from({ length: 8 }, (_, level) => [
      `L${level}`,
      level === 7 ? { type: "string" } : { allOf: refs(`L${level + 1}`, 10) },
    ]),
  ),
};

describe("measureReintersectAppJsonSchema", () => {
  it("accepts schemas with shared local definitions", () => {
    const measured = measureReintersectAppJsonSchema(
      {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        $id: "props",
        type: "object",
        properties: {
          owner: { $ref: "#/$defs/Person" },
          reviewers: { type: "array", items: { $ref: "#/$defs/Person" } },
          status: { enum: ["open", "closed"], default: "open" },
        },
        required: ["owner"],
        $defs: { Person: { type: "object", properties: { id: { type: "string" } } } },
      },
      REINTERSECT_APP_JSON_SCHEMA_BUDGET,
    );

    expect(Either.isRight(measured)).toBe(true);
  });

  it("stops measuring an expansion bomb as soon as it passes the budget", () => {
    const started = performance.now();

    expect(complexity(fanOutBomb)).toBe("oversized");
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("counts references reached through properties named like data keywords", () => {
    const named = Object.fromEntries(
      ["enum", "const", "default", "examples"].map((name) => [name, { $ref: "#/$defs/L0" }]),
    );
    const levels = Object.fromEntries(
      Array.from({ length: 8 }, (_, level) => [
        `L${level}`,
        level === 7
          ? { type: "string" }
          : {
              type: "object",
              properties: Object.fromEntries(
                ["enum", "const", "default", "examples"].map((name) => [
                  name,
                  { $ref: `#/$defs/L${level + 1}` },
                ]),
              ),
            },
      ]),
    );

    expect(complexity({ type: "object", properties: named, $defs: levels })).toBe("oversized");
  });

  it("leaves references inside data keywords alone", () => {
    expect(
      complexity({
        type: "object",
        default: { $ref: "#" },
        examples: [{ $ref: "https://example.com/elsewhere.json", id: "nested" }],
        const: { $id: "https://example.com/data" },
      }),
    ).toBeNull();
  });

  it("rejects reference cycles through $defs, the root and plain pointers", () => {
    expect(
      complexity({
        $ref: "#/$defs/Node",
        $defs: {
          Node: { type: "object", properties: { next: { $ref: "#/$defs/Node" } } },
        },
      }),
    ).toBe("cyclic");
    expect(complexity({ type: "object", properties: { self: { $ref: "#" } } })).toBe("cyclic");
    expect(
      complexity({
        type: "object",
        properties: { a: { type: "array", items: { $ref: "#/properties/a" } } },
      }),
    ).toBe("cyclic");
  });

  it("rejects references the validator would resolve somewhere else", () => {
    expect(complexity({ $ref: "https://example.com/schema.json" })).toBe("unsupported-reference");
    expect(complexity({ $ref: "#Person" })).toBe("unsupported-reference");
    expect(complexity({ $dynamicRef: "#meta" })).toBe("unsupported-reference");
    expect(
      complexity({
        type: "object",
        properties: { inner: { $id: "https://example.com/inner", $ref: "#/$defs/x" } },
      }),
    ).toBe("unsupported-reference");
  });

  it("caps serialized size, not only node count", () => {
    expect(
      complexity({
        type: "object",
        properties: Object.fromEntries(
          Array.from({ length: 100 }, (_, index) => [`p${index}`, { $ref: "#/$defs/Wordy" }]),
        ),
        $defs: { Wordy: { type: "string", description: "x".repeat(4096) } },
      }),
    ).toBe("oversized");
  });

  it("caps nesting depth", () => {
    const nested = Array.from({ length: 200 }).reduce<unknown>(
      (inner) => ({ type: "array", items: inner }),
      { type: "string" },
    );

    expect(complexity(nested)).toBe("oversized");
  });

  it("treats a reference to a missing definition as a leaf", () => {
    expect(
      measureReintersectAppJsonSchema(
        { $ref: "#/$defs/Missing" },
        REINTERSECT_APP_JSON_SCHEMA_BUDGET,
      ).pipe(Either.map(({ nodes }) => REINTERSECT_APP_JSON_SCHEMA_BUDGET.nodes - nodes)),
    ).toEqual(Either.right(2));
  });
});
