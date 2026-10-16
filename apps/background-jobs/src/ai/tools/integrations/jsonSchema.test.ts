import { describe, expect, it } from "@effect/vitest";
import { modelJsonSchema } from "./jsonSchema";

describe("modelJsonSchema", () => {
  it("inlines $defs references and drops schema bookkeeping", () => {
    expect(
      modelJsonSchema({
        $schema: "https://json-schema.org/draft/2020-12/schema",
        $id: "props",
        type: "object",
        properties: {
          due: { $ref: "#/$defs/DateFromString", description: "When it is due" },
          owner: { $ref: "#/definitions/Owner" },
        },
        required: ["due"],
        $defs: { DateFromString: { type: "string", format: "date-time" } },
        definitions: { Owner: { type: "object", properties: { id: { type: "string" } } } },
      }),
    ).toEqual({
      type: "object",
      properties: {
        due: { type: "string", format: "date-time", description: "When it is due" },
        owner: { type: "object", properties: { id: { type: "string" } } },
      },
      required: ["due"],
    });
  });

  it("leaves a recursive reference permissive instead of unrolling it", () => {
    const schema = modelJsonSchema({
      type: "object",
      properties: { tree: { $ref: "#/$defs/Node" } },
      $defs: {
        Node: {
          type: "object",
          properties: { children: { type: "array", items: { $ref: "#/$defs/Node" } } },
        },
      },
    });

    expect(schema).toEqual({ type: "object", properties: { tree: {} } });
  });

  it("keeps an expansion bomb bounded by leaving its references permissive", () => {
    const levels = Object.fromEntries(
      Array.from({ length: 8 }, (_, level) => [
        `L${level}`,
        level === 7
          ? { type: "string" }
          : { allOf: Array.from({ length: 10 }, () => ({ $ref: `#/$defs/L${level + 1}` })) },
      ]),
    );
    const started = performance.now();

    const schema = modelJsonSchema({
      type: "object",
      properties: Object.fromEntries(
        Array.from({ length: 10 }, (_, index) => [`p${index}`, { $ref: "#/$defs/L0" }]),
      ),
      $defs: levels,
    });

    expect(performance.now() - started).toBeLessThan(1000);
    expect(JSON.stringify(schema).length).toBeLessThan(1000);
    expect(schema).toMatchObject({ type: "object", properties: { p0: {}, p9: {} } });
  });

  it("copies data keywords verbatim and resolves each definitions keyword on its own", () => {
    expect(
      modelJsonSchema({
        type: "object",
        default: { $ref: "#/$defs/Big" },
        properties: {
          crossed: { $ref: "#/$defs/OnlyInDefinitions" },
          nested: { $ref: "#/$defs/Big/properties" },
        },
        $defs: { Big: { type: "object", properties: {} } },
        definitions: { OnlyInDefinitions: { type: "string" } },
      }),
    ).toEqual({
      type: "object",
      default: { $ref: "#/$defs/Big" },
      properties: { crossed: {}, nested: {} },
    });
  });

  it("keeps properties whose names look like keywords", () => {
    expect(
      modelJsonSchema({
        type: "object",
        properties: { definitions: { type: "string" }, $id: { type: "number" } },
      }),
    ).toEqual({
      type: "object",
      properties: { definitions: { type: "string" }, $id: { type: "number" } },
    });
  });

  it("drops references it cannot resolve and returns an empty schema for non-objects", () => {
    expect(modelJsonSchema({ $ref: "https://example.com/schema.json", title: "Remote" })).toEqual({
      title: "Remote",
    });
    expect(modelJsonSchema("not a schema")).toEqual({});
  });
});
