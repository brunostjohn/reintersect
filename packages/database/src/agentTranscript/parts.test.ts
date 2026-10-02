import type { TranscriptPart } from "./types.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  closerKind,
  getReasoningHeading,
  isChainPart,
  isErrorPart,
  isProgressUpdatePart,
  isTaskOutcomePart,
  startsWithReasoningHeading,
} from "./parts.ts";

const part = (value: unknown) => value as TranscriptPart;

describe("closing parts", () => {
  it("treats only text with words as a visible reply", () => {
    expect(closerKind(part({ type: "text", state: "done", text: "Done." }))).toStrictEqual(
      Option.some("text"),
    );
    expect(closerKind(part({ type: "text", state: "streaming", text: " \n " }))).toStrictEqual(
      Option.none(),
    );
  });

  it("recognises an agent error by its data part type", () => {
    const error = part({ type: "data-agentError", id: "agent-error", data: { kind: "internal" } });

    expect(isErrorPart(error)).toBe(true);
    expect(isErrorPart(part({ type: "data-userContent", data: {} }))).toBe(false);
  });

  it("closes on a progress update only once it has words", () => {
    const update = (input: unknown) =>
      part({ type: "tool-ReportProgress", state: "input-available", toolCallId: "up", input });

    expect(isProgressUpdatePart(update({ update: "Linear has no Platform team." }))).toBe(true);
    expect(isProgressUpdatePart(update({ update: "   " }))).toBe(false);
    expect(isProgressUpdatePart(update({}))).toBe(false);
    expect(isProgressUpdatePart(update(undefined))).toBe(false);
  });

  it("closes on a task outcome only once its sentence has words", () => {
    const outcome = (type: string, input: unknown) =>
      part({ type, state: "input-available", toolCallId: "outcome", input });

    expect(isTaskOutcomePart(outcome("tool-TaskComplete", { summary: "Filed it." }))).toBe(true);
    expect(isTaskOutcomePart(outcome("tool-TaskFailed", { reason: "No access." }))).toBe(true);
    expect(isTaskOutcomePart(outcome("tool-TaskComplete", { reason: "No access." }))).toBe(false);
    expect(isTaskOutcomePart(outcome("tool-TaskFailed", { reason: "" }))).toBe(false);
  });

  it("never closes on a task outcome whose arguments are still streaming", () => {
    const outcome = (state: string) =>
      part({
        type: "tool-TaskComplete",
        state,
        toolCallId: "outcome",
        input: { summary: "Fixed the bu" },
      });

    expect(isTaskOutcomePart(outcome("input-streaming"))).toBe(false);
    expect(closerKind(outcome("input-streaming"))).toStrictEqual(Option.none());
    expect(isTaskOutcomePart(outcome("input-available"))).toBe(true);
    expect(isTaskOutcomePart(outcome("output-available"))).toBe(true);
    expect(
      isTaskOutcomePart(part({ type: "tool-TaskComplete", input: { summary: "Done." } })),
    ).toBe(false);
  });
});

describe("isChainPart", () => {
  const tool = (name: string) =>
    part({ type: `tool-${name}`, state: "input-available", toolCallId: name, input: {} });

  it("shows coding work but hides infrastructure calls", () => {
    expect(isChainPart(tool("ReadFile"))).toBe(true);
    expect(isChainPart(tool("CaptureScreenshot"))).toBe(true);
    expect(isChainPart(tool("ListRepositories"))).toBe(false);
    expect(isChainPart(tool("CheckCommand"))).toBe(false);
  });

  it("shows the connector, todo, asset and emoji tools", () => {
    expect(isChainPart(tool("SearchConnectorTools"))).toBe(true);
    expect(isChainPart(tool("TodoWrite"))).toBe(true);
    expect(isChainPart(tool("ViewAsset"))).toBe(true);
    expect(isChainPart(tool("ListEmojis"))).toBe(true);
  });

  it("hides memory tools, step markers, sources and unknown parts", () => {
    expect(isChainPart(tool("SearchMemories"))).toBe(false);
    expect(isChainPart(part({ type: "step-start" }))).toBe(false);
    expect(isChainPart(part({ type: "source-url", sourceId: "s", url: "https://a.b" }))).toBe(
      false,
    );
    expect(isChainPart(part({ type: "text", text: "Visible text is a closer." }))).toBe(false);
  });

  it("shows a thought while it streams, even before it has words", () => {
    expect(isChainPart(part({ type: "reasoning", state: "streaming", text: "" }))).toBe(true);
    expect(isChainPart(part({ type: "reasoning", state: "done", text: "\n" }))).toBe(false);
    expect(isChainPart(part({ type: "reasoning", state: "done", text: "Plain." }))).toBe(true);
  });
});

describe("getReasoningHeading", () => {
  it("reads a bold first line as the heading", () => {
    expect(getReasoningHeading("**Planning**\nFirst body.")).toBe("Planning");
    expect(getReasoningHeading("\n  **Planning**  ")).toBe("Planning");
  });

  it("reads an unterminated heading while it streams", () => {
    expect(getReasoningHeading("**Plann")).toBe("Plann");
  });

  it("ignores prose and bold text that is not the whole line", () => {
    expect(getReasoningHeading("First thought.")).toBeUndefined();
    expect(getReasoningHeading("**Planning** the next step")).toBeUndefined();
    expect(startsWithReasoningHeading("First thought.")).toBe(false);
    expect(startsWithReasoningHeading("**Regrouping**\nSecond body.")).toBe(true);
  });
});
