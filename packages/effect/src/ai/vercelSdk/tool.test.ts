import { TypeValidationError } from "@ai-sdk/provider";
import { describe, expect, it } from "@effect/vitest";
import { asSchema } from "ai";
import { Context, Effect, Layer, Runtime, Schema } from "effect";
import { tool } from "./tool";

const runtime = Runtime.defaultRuntime;

const makeTool = (inputSchema: Schema.Schema<any, any, never>) =>
  tool({
    description: "test tool",
    inputSchema,
    runtime,
  });

describe("tool inputSchema conversion", () => {
  it("produces a JSON schema the AI SDK can resolve", () => {
    const t = makeTool(
      Schema.Struct({ circleId: Schema.String, limit: Schema.optional(Schema.Number) }),
    );

    // regression: accessing .jsonSchema used to throw because effect's
    // standardSchemaV1 lacks the Standard JSON Schema extension
    const { jsonSchema } = asSchema(t.inputSchema);

    expect(jsonSchema).toMatchObject({
      type: "object",
      required: ["circleId"],
      properties: {
        circleId: { type: "string" },
        limit: { type: "number" },
      },
      additionalProperties: false,
    });
  });

  it("maps empty structs to an empty object schema", () => {
    const t = makeTool(Schema.Struct({}));

    expect(asSchema(t.inputSchema).jsonSchema).toStrictEqual({
      type: "object",
      properties: {},
      additionalProperties: false,
    });
  });

  it("decodes valid input", async () => {
    const t = makeTool(Schema.Struct({ circleId: Schema.String }));

    const result = await asSchema(t.inputSchema).validate?.({ circleId: "abc" });

    expect(result).toStrictEqual({ success: true, value: { circleId: "abc" } });
  });

  it("rejects invalid input with a TypeValidationError", async () => {
    const t = makeTool(Schema.Struct({ circleId: Schema.String }));

    const result = await asSchema(t.inputSchema).validate?.({ circleId: 42 });

    expect(result?.success).toBe(false);
    if (result?.success === false) {
      expect(result.error).toBeInstanceOf(TypeValidationError);
    }
  });

  it("drops blank optional parameters before validation", async () => {
    const t = makeTool(
      Schema.Struct({
        required: Schema.String,
        optional: Schema.optional(Schema.String),
        count: Schema.optional(Schema.Int),
      }),
    );

    const result = await asSchema(t.inputSchema).validate?.({
      required: "",
      optional: " \t",
      count: null,
    });

    expect(result?.success).toBe(true);
    expect(result?.success === true ? Object.keys(result.value).sort() : []).toStrictEqual([
      "required",
    ]);
    expect(result).toStrictEqual({ success: true, value: { required: "" } });
  });

  it("keeps an optional parameter the model actually filled in", async () => {
    const t = makeTool(
      Schema.Struct({
        required: Schema.String,
        optional: Schema.optional(Schema.String),
      }),
    );

    const result = await asSchema(t.inputSchema).validate?.({ required: "a", optional: "x" });

    expect(result).toStrictEqual({ success: true, value: { required: "a", optional: "x" } });
  });

  it("still hands a blank required parameter to the schema", async () => {
    const t = makeTool(
      Schema.Struct({
        required: Schema.String.pipe(Schema.nonEmptyString()),
        optional: Schema.optional(Schema.String),
      }),
    );

    const result = await asSchema(t.inputSchema).validate?.({ required: "", optional: "" });

    expect(result?.success).toBe(false);
  });
});

describe("tool execute", () => {
  class TestService extends Context.Tag("TestService")<TestService, { readonly value: number }>() {}

  it("runs the effect through the provided runtime, resolving services and spans", async () => {
    // regression: execute used to call Runtime.runPromise(managedRuntime, ...), which
    // throws `undefined is not an object (evaluating 'self.locals')` as soon as the
    // effect accesses a service or span
    const serviceRuntime = Effect.runSync(
      Effect.provide(Effect.runtime<TestService>(), Layer.succeed(TestService, { value: 42 })),
    );

    const t = tool({
      description: "test tool",
      inputSchema: Schema.Struct({}),
      runtime: serviceRuntime,
      execute: Effect.fn("test.execute")(function* () {
        const { value } = yield* TestService;
        return { value };
      }),
    });

    const result = await t.execute?.({}, { toolCallId: "call_1", messages: [], context: {} });

    expect(result).toStrictEqual({ value: 42 });
  });

  it("serializes non-JSON values in the result to JSONValues", async () => {
    // regression: tool outputs are validated against the AI SDK's JSONValue schema
    // when they are fed back to the model — raw Dates (e.g. from Prisma rows) made
    // standardizePrompt throw a ZodError on the next generation step
    const t = tool({
      description: "test tool",
      inputSchema: Schema.Struct({}),
      runtime,
      execute: () =>
        Effect.succeed({
          createdAt: new Date(0),
          count: 42n,
          nested: [{ at: new Date(0), skipped: undefined }],
        }),
    });

    const result = await t.execute?.({}, { toolCallId: "call_1", messages: [], context: {} });

    expect(result).toStrictEqual({
      createdAt: "1970-01-01T00:00:00.000Z",
      count: "42",
      nested: [{ at: "1970-01-01T00:00:00.000Z" }],
    });
  });

  it("rejects with the squashed failure so the model reads the message, not a stack", async () => {
    const failure = new Error(JSON.stringify({ error: { code: "NOT_FOUND" } }));
    const t = tool({
      description: "test tool",
      inputSchema: Schema.Struct({}),
      runtime,
      execute: (): Effect.Effect<{ readonly ok: true }> => Effect.die(failure),
    });

    await expect(t.execute?.({}, { toolCallId: "call_1", messages: [], context: {} })).rejects.toBe(
      failure,
    );
  });
});
