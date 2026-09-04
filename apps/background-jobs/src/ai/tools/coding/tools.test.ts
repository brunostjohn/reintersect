import { describe, expect, it } from "vitest";
import { CODING_TOOL_NAMES } from "#exports/ai/codingToolNames";
import { CodingToolkit } from "./tools";

describe("CodingToolkit", () => {
  it("exposes exactly the tool names the dashboard renders", () => {
    expect([...CODING_TOOL_NAMES].sort()).toEqual(Object.keys(CodingToolkit.tools).sort());
  });
});
