import type { TranscriptPart } from "./types.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  HARNESS_CHAIN_TOOL_NAMES,
  HARNESS_QUIET_TOOL_NAMES,
  harnessToolName,
  isDynamicToolPart,
  isQuietHarnessPart,
  readsOwnOutput,
} from "./harnessTools.ts";

const part = (value: unknown) => value as TranscriptPart;

const harness = (type: string, input: unknown = {}) =>
  part({ type, toolCallId: type, state: "output-available", input, providerExecuted: true });

const OWN_TASK_OUTPUT =
  "/tmp/claude-1000/-reintersect-sandbox/e294744c-4a83-4b7f-a2d4-7c232ba43925/tasks/b92sw9t6q.output";

const OWN_TOOL_RESULT =
  "/tmp/claude-1000/-reintersect-sandbox/e294744c-4a83-4b7f-a2d4-7c232ba43925/tool-results/toolu_1.txt";

describe("harnessToolName", () => {
  it("names a tool part by its type and a dynamic tool by its tool name", () => {
    expect(harnessToolName(harness("tool-read"))).toStrictEqual(Option.some("read"));
    expect(harnessToolName(harness("tool-apply_patch"))).toStrictEqual(Option.some("apply_patch"));
    expect(
      harnessToolName(part({ type: "dynamic-tool", toolName: "mcp__linear__list_issues" })),
    ).toStrictEqual(Option.some("mcp__linear__list_issues"));
  });

  it("names nothing that is not a tool call", () => {
    expect(harnessToolName(part({ type: "text", text: "Done." }))).toStrictEqual(Option.none());
    expect(harnessToolName(part({ type: "step-start" }))).toStrictEqual(Option.none());
    expect(harnessToolName({ type: "dynamic-tool" })).toStrictEqual(Option.none());
  });
});

describe("isDynamicToolPart", () => {
  it("accepts only dynamic tool parts", () => {
    expect(isDynamicToolPart(part({ type: "dynamic-tool", toolName: "fileChange" }))).toBe(true);
    expect(isDynamicToolPart(harness("tool-fileChange"))).toBe(false);
  });
});

describe("isQuietHarnessPart", () => {
  it.each(HARNESS_QUIET_TOOL_NAMES)("keeps %s quiet", (name) => {
    expect(isQuietHarnessPart(harness(`tool-${name}`))).toBe(true);
  });

  it.each(HARNESS_CHAIN_TOOL_NAMES)("never keeps %s quiet on its name alone", (name) => {
    expect(isQuietHarnessPart(harness(`tool-${name}`))).toBe(false);
  });

  it("keeps a read of the harness's own task output or tool result quiet", () => {
    expect(isQuietHarnessPart(harness("tool-read", { file_path: OWN_TASK_OUTPUT }))).toBe(true);
    expect(isQuietHarnessPart(harness("tool-read", { file_path: OWN_TOOL_RESULT }))).toBe(true);
    expect(isQuietHarnessPart(harness("tool-read", { file_path: "spike-notes.md" }))).toBe(false);
    expect(isQuietHarnessPart(harness("tool-read", { file_path: "/tmp/notes.output" }))).toBe(
      false,
    );
    expect(isQuietHarnessPart(harness("tool-write", { file_path: OWN_TASK_OUTPUT }))).toBe(false);
  });

  it("applies the quiet names to dynamic tools too", () => {
    expect(isQuietHarnessPart(part({ type: "dynamic-tool", toolName: "ToolSearch" }))).toBe(true);
    expect(isQuietHarnessPart(part({ type: "dynamic-tool", toolName: "fileChange" }))).toBe(false);
  });

  it("reads own output only from a decodable path", () => {
    expect(readsOwnOutput({ file_path: OWN_TASK_OUTPUT })).toBe(true);
    expect(readsOwnOutput({ path: OWN_TASK_OUTPUT })).toBe(false);
    expect(readsOwnOutput(undefined)).toBe(false);
  });
});

describe("harness tool name lists", () => {
  it("never lists a tool as both a step and quiet", () => {
    const quiet = new Set<string>(HARNESS_QUIET_TOOL_NAMES);

    expect(HARNESS_CHAIN_TOOL_NAMES.filter((name) => quiet.has(name))).toStrictEqual([]);
  });
});
