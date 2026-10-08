/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { TurnSegment } from "./types";
import { Option } from "effect";
import { pendingClientPartOf, turnCopyText, turnFailure, turnHasContent } from "./turnState";

const segment = (overrides: Partial<TurnSegment>): TurnSegment => ({
  key: "message-1:0",
  id: "segment-1",
  anchor: 0,
  kind: "chain",
  complete: true,
  part: null,
  persisted: true,
  itemCount: 0,
  items: [],
  ...overrides,
});

const text = (anchor: number, value: string) =>
  segment({ anchor, kind: "text", part: { type: "text", text: value } });

it("joins text segments for copy", () => {
  expect(turnCopyText([text(1, " First "), segment({}), text(3, ""), text(4, "Second")])).toBe(
    "First\n\nSecond",
  );
});

it("treats an empty pending chain as no content", () => {
  expect(turnHasContent([segment({ complete: false })])).toBe(false);
  expect(turnHasContent([segment({ itemCount: 2 })])).toBe(true);
  expect(turnHasContent([segment({})], 1)).toBe(true);
  expect(turnHasContent([text(1, "Done.")])).toBe(true);
});

it("reports a failed error segment", () => {
  const failed = segment({
    kind: "error",
    part: {
      type: "data-agentError",
      data: { kind: "internal", phase: "failed", provider: null, title: "x", retryable: true },
    },
  });

  expect(Option.isSome(turnFailure([text(0, "Hi"), failed]))).toBe(true);
  expect(Option.isNone(turnFailure([text(0, "Hi")]))).toBe(true);
});

it("reads the pending client tool from the transcript summary first", () => {
  const pending = pendingClientPartOf({
    message: {
      transcriptSummary: {
        pendingClientTools: [
          { toolCallId: "call-1", type: "tool-multiChoice", input: { questions: [] } },
        ],
      },
    },
    segments: [],
  });

  expect(pending).toEqual({
    type: "tool-multiChoice",
    toolCallId: "call-1",
    state: "input-available",
    input: { questions: [] },
  });
});

it("falls back to a pending client tool in local chain items", () => {
  const part = {
    type: "tool-createConnection",
    toolCallId: "call-2",
    state: "input-available",
    input: { toolkitSlug: "linear" },
  };
  const pending = pendingClientPartOf({
    message: undefined,
    segments: [
      segment({
        items: [
          {
            key: "message-1:1",
            partIndex: 1,
            part: part as never,
            preview: { ...part, hasDetail: false } as never,
            local: true,
          },
        ],
      }),
    ],
  });

  expect(pending?.toolCallId).toBe("call-2");
});
