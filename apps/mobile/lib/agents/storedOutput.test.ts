/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Option } from "effect";
import { codeBlockOf, hasStoredOutput, storedOutputOf, withOutput } from "./storedOutput";

const CONNECTOR_SUMMARY = {
  outputStored: true,
  bytes: 5_800_000,
  data: {
    results: [
      { index: 0, tool_slug: "LINEAR_LIST_ISSUES", successful: true, itemCount: 2000 },
      { index: 1, successful: false, error: "Rate limited" },
    ],
  },
};

describe("stored tool outputs", () => {
  it("reads the connector call summary the worker keeps in the replica", () => {
    expect(Option.getOrThrow(storedOutputOf(CONNECTOR_SUMMARY))).toEqual({
      kind: "connector",
      calls: [
        { index: 0, toolSlug: "LINEAR_LIST_ISSUES", successful: true, itemCount: 2000 },
        { index: 1, successful: false, error: "Rate limited" },
      ],
    });
    expect(
      Option.getOrThrow(storedOutputOf({ outputStored: true, bytes: 300_000, preview: "[{" })),
    ).toEqual({ kind: "preview", preview: "[{" });
  });

  it("restores the full output onto the part once it loads", () => {
    const part = { type: "tool-ExecuteConnectorTools", output: CONNECTOR_SUMMARY };

    expect(hasStoredOutput(part)).toBe(true);
    expect(hasStoredOutput(withOutput(part, { data: { results: [] } }))).toBe(false);
  });

  it("renders partial and empty payloads without crashing", () => {
    expect(Option.isNone(codeBlockOf(undefined))).toBe(true);
    expect(Option.isNone(codeBlockOf({}))).toBe(true);
    expect(Option.isNone(codeBlockOf("   "))).toBe(true);
    expect(Option.getOrThrow(codeBlockOf({ team: "REI" }))).toEqual({
      language: "json",
      content: '{\n  "team": "REI"\n}',
    });
  });
});
