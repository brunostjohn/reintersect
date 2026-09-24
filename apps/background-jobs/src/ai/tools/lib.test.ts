import { Either, JSONSchema, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { formatDisplayName, optionalArgument, presentArgument } from "./lib";

const DESCRIPTION = "The repository this belongs to.";

const Parameters = Schema.Struct({
  text: Schema.String,
  repository: optionalArgument(
    Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(256)),
    DESCRIPTION,
  ),
});

const decode = Schema.decodeUnknownEither(Parameters);

interface ParameterJsonSchema {
  readonly required?: ReadonlyArray<string>;
  readonly properties: Record<string, JsonSchemaNode | undefined>;
}

interface JsonSchemaNode {
  readonly description?: string;
  readonly anyOf?: ReadonlyArray<unknown>;
}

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

describe("presentArgument", () => {
  it("reads a placeholder argument as nothing at all", () => {
    expect(presentArgument(undefined)).toBeUndefined();
    expect(presentArgument(null)).toBeUndefined();
    expect(presentArgument("")).toBeUndefined();
    expect(presentArgument("   ")).toBeUndefined();
    expect(presentArgument("none")).toBeUndefined();
    expect(presentArgument("None")).toBeUndefined();
    expect(presentArgument("null")).toBeUndefined();
    expect(presentArgument("UNKNOWN")).toBeUndefined();
    expect(presentArgument("n/a")).toBeUndefined();
    expect(presentArgument("undefined")).toBeUndefined();
    expect(presentArgument("  circle-1 ")).toBe("circle-1");
  });
});

describe("optionalArgument", () => {
  it("decodes every placeholder a strict caller fills the property with as absent", () => {
    const placeholders = ["", "   ", "none", "None", "null", "n/a", "undefined", "unknown"];

    expect(placeholders.map((repository) => decode({ text: "fact", repository }))).toStrictEqual(
      placeholders.map(() => Either.right({ text: "fact" })),
    );
    expect(decode({ text: "fact", repository: null })).toStrictEqual(
      Either.right({ text: "fact" }),
    );
    expect(decode({ text: "fact" })).toStrictEqual(Either.right({ text: "fact" }));
  });

  it("keeps a real value and its strict schema", () => {
    expect(decode({ text: "fact", repository: " acme/widget " })).toStrictEqual(
      Either.right({ text: "fact", repository: "acme/widget" }),
    );
    expect(Either.isLeft(decode({ text: "fact", repository: "x".repeat(257) }))).toBe(true);
  });

  it("emits a plain optional string the model can always fill", () => {
    const schema = JSONSchema.make(Parameters) as unknown as ParameterJsonSchema;

    expect(schema.required ?? []).not.toContain("repository");
    expect(schema.properties.repository?.description).toBe(DESCRIPTION);
    expect(schema.properties.repository?.anyOf).toStrictEqual([
      { type: "string", description: DESCRIPTION },
      { type: "null" },
    ]);
  });
});
