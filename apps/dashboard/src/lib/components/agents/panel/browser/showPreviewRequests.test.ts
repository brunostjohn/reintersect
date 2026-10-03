import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { isChainPart } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "vitest";
import { showPreviewRequests } from "./showPreviewRequests";

const call = (overrides: Record<string, unknown> = {}) => ({
  type: "tool-ShowPreview",
  toolCallId: "call-1",
  state: "output-available",
  input: { previewId: "preview-1", path: "/checkout" },
  ...overrides,
});

describe("showPreviewRequests", () => {
  it("reads a settled call from the Reintersect agent and from a harness", () => {
    expect(
      showPreviewRequests([
        call(),
        call({
          type: "dynamic-tool",
          toolName: "mcp__harness-tools__ShowPreview",
          toolCallId: "call-2",
          input: { previewId: "preview-2" },
        }),
      ]),
    ).toStrictEqual([
      { toolCallId: "call-1", previewId: "preview-1", path: "/checkout" },
      { toolCallId: "call-2", previewId: "preview-2", path: undefined },
    ]);
  });

  it("reads a call as soon as its input is complete, before the tool answers", () => {
    expect(showPreviewRequests([call({ state: "input-available" })])).toStrictEqual([
      { toolCallId: "call-1", previewId: "preview-1", path: "/checkout" },
    ]);
  });

  it("skips calls still streaming, calls that failed, and other tools", () => {
    expect(
      showPreviewRequests([
        call({ state: "input-streaming" }),
        call({ state: "output-error" }),
        call({ type: "tool-StartPreview" }),
        call({ type: "dynamic-tool", toolName: "mcp__linear__ShowPreview" }),
        call({ type: "dynamic-tool", toolName: "mcp__harness-tools__ShowPreviewImage" }),
        { type: "text", text: "ShowPreview" },
      ]),
    ).toStrictEqual([]);
  });

  it("stays in the chain, which is what puts it in the live tail the navigator reads", () => {
    expect(isChainPart(call() as TranscriptPart)).toBe(true);
  });

  it("drops a path the preview could not open and keeps the request", () => {
    expect(
      showPreviewRequests([
        call({ input: { previewId: "preview-1", path: "//evil.example" } }),
        call({ toolCallId: "call-3", input: { previewId: "preview-1", path: null } }),
      ]),
    ).toStrictEqual([
      { toolCallId: "call-1", previewId: "preview-1", path: undefined },
      { toolCallId: "call-3", previewId: "preview-1", path: undefined },
    ]);
  });
});
