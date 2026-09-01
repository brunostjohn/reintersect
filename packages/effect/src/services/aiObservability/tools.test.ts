import { Tool } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  fitToolsToBudget,
  toolsFromAiSdkPreparedTools,
  toolsFromEffectTools,
} from "#services/aiObservability/tools";

describe("tool definitions", () => {
  it("serialises effect tools with their JSON schema", () => {
    const GetCircles = Tool.make("GetCircles", {
      description: "List circles",
      parameters: { query: Schema.String },
    });

    const [tool] = toolsFromEffectTools([GetCircles]);

    expect(tool).toMatchObject({
      type: "function",
      function: {
        name: "GetCircles",
        description: "List circles",
        parameters: { type: "object", properties: { query: { type: "string" } } },
      },
    });
  });

  it("keeps only function tools from AI SDK prepared definitions", () => {
    expect(
      toolsFromAiSdkPreparedTools([
        {
          type: "function",
          name: "search",
          description: "Search",
          inputSchema: { type: "object" },
        },
        { type: "provider-defined", id: "anthropic.web_search" },
      ]),
    ).toEqual([
      {
        type: "function",
        function: { name: "search", description: "Search", parameters: { type: "object" } },
      },
    ]);
    expect(toolsFromAiSdkPreparedTools(undefined)).toEqual([]);
  });

  it("collapses parameters when the tool catalogue exceeds the budget", () => {
    const tools = Array.from({ length: 3 }, (_, index) => ({
      type: "function" as const,
      function: {
        name: `tool-${index}`,
        parameters: { enum: Array.from({ length: 60_000 }, () => "x") },
      },
    }));

    const fitted = fitToolsToBudget(tools);

    expect(fitted.truncated).toBe(true);
    expect(fitted.tools.map((tool) => tool.function.parameters)).toEqual([
      { type: "object" },
      { type: "object" },
      { type: "object" },
    ]);
    expect(
      fitToolsToBudget(
        tools
          .slice(0, 1)
          .map((tool) => ({ ...tool, function: { ...tool.function, parameters: {} } })),
      ),
    ).toMatchObject({ truncated: false });
  });
});
