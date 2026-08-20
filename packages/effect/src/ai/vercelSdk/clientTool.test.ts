import { TypeValidationError } from "@ai-sdk/provider";
import { describe, expect, it } from "@effect/vitest";
import { asSchema } from "ai";
import { Effect, Schema } from "effect";
import { clientTool } from "./clientTool";

const makeClientTool = (inputSchema: Schema.Schema<any, any, never>) =>
  clientTool({
    description: "test client tool",
    inputSchema,
    outputSchema: Schema.Struct({ ok: Schema.Boolean }),
  });

describe("clientTool", () => {
  it("produces a tool without an execute function", () => {
    const t = makeClientTool(Schema.Struct({ circleId: Schema.String }));

    expect(t.execute).toBeUndefined();
  });

  it("converts input and output schemas to JSON schemas the AI SDK can resolve", () => {
    const t = makeClientTool(Schema.Struct({ circleId: Schema.String }));

    expect(asSchema(t.inputSchema).jsonSchema).toMatchObject({
      type: "object",
      required: ["circleId"],
      properties: { circleId: { type: "string" } },
      additionalProperties: false,
    });
    expect(asSchema(t.outputSchema).jsonSchema).toMatchObject({
      type: "object",
      required: ["ok"],
      properties: { ok: { type: "boolean" } },
      additionalProperties: false,
    });
  });

  it("maps empty structs to an empty object schema", () => {
    const t = makeClientTool(Schema.Struct({}));

    expect(asSchema(t.inputSchema).jsonSchema).toStrictEqual({
      type: "object",
      properties: {},
      additionalProperties: false,
    });
  });

  it("rejects invalid input with a TypeValidationError", async () => {
    const t = makeClientTool(Schema.Struct({ circleId: Schema.String }));

    const result = await asSchema(t.inputSchema).validate?.({ circleId: 42 });

    expect(result?.success).toBe(false);
    if (result?.success === false) {
      expect(result.error).toBeInstanceOf(TypeValidationError);
    }
  });

  it("accepts output schemas whose encoded side differs and decodes into the output type", async () => {
    const t = clientTool({
      description: "test client tool",
      inputSchema: Schema.Struct({}),
      outputSchema: Schema.Struct({
        at: Schema.Date,
        count: Schema.optionalWith(Schema.Number, { default: () => 0 }),
      }),
    });

    const result = await asSchema(t.outputSchema).validate?.({ at: "1970-01-01T00:00:00.000Z" });

    expect(result).toStrictEqual({ success: true, value: { at: new Date(0), count: 0 } });
  });
});

describe("clientTool type contract", () => {
  const rejected = [
    () =>
      clientTool({
        description: "test client tool",
        inputSchema: Schema.Struct({}),
        outputSchema: Schema.Struct({ ok: Schema.Boolean }),
        // @ts-expect-error - client tools must not define execute
        execute: () => Effect.succeed({ ok: true }),
      }),
    () => {
      const missingOutputSchema = {
        description: "test client tool",
        inputSchema: Schema.Struct({}),
      };

      // @ts-expect-error - client tools require an outputSchema
      return clientTool(missingOutputSchema);
    },
  ];

  it("rejects execute and missing outputSchema at the type level", () => {
    expect(rejected).toHaveLength(2);
  });
});
