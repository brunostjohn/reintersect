import { OpenApi } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { Api } from "#api";
import { AgentItemOutputSchema } from "#schema/agentItemOutputs";

const OUTPUT_REF = { $ref: "#/components/schemas/AgentItemOutputJson" };

describe("AgentItemOutputSchema", () => {
  it("keeps any JSON value the agent received", () => {
    const decode = Schema.decodeUnknownSync(AgentItemOutputSchema);
    const output = {
      successful: true,
      error: null,
      data: { results: [{ index: 0, tags: ["issue", 1.5, false, null], nested: [[{}]] }] },
    };

    expect(decode({ output })).toStrictEqual({ output });
    expect(decode({ output: "plain text" })).toStrictEqual({ output: "plain text" });
    expect(decode({ output: null })).toStrictEqual({ output: null });
  });

  it("refuses values JSON can't carry", () => {
    const isOutput = Schema.is(AgentItemOutputSchema);

    expect(isOutput({})).toBe(false);
    expect(isOutput({ output: undefined })).toBe(false);
    expect(isOutput({ output: { size: 1n } })).toBe(false);
    expect(isOutput({ output: [Number.NaN] })).toBe(false);
    expect(isOutput({ output: { at: Symbol("at") } })).toBe(false);
  });

  it("documents the output as a recursive JSON value in the OpenAPI spec", () => {
    const spec = OpenApi.fromApi(Api);

    expect(spec.components.schemas.AgentItemOutputJson).toMatchObject({
      description: "The tool output exactly as the agent received it.",
      anyOf: expect.arrayContaining([
        { type: "string" },
        { type: "boolean" },
        { type: "null" },
        expect.objectContaining({ type: "array", items: OUTPUT_REF }),
        expect.objectContaining({ type: "object", additionalProperties: OUTPUT_REF }),
      ]),
    });
  });
});
