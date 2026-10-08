/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { appendLiveAnchor, liveTail, locateLiveParts } from "./liveParts";

type Part = AgentUIMessage["parts"][number];

const text = (value: string): Part => ({ type: "text", text: value });

it("keeps raw positions when the stream starts at the first part", () => {
  const located = locateLiveParts({
    parts: [text("a"), text("b")],
    anchors: [{ rawIndex: 0, partIndex: 0 }],
  });

  expect(located.map(({ partIndex }) => partIndex)).toEqual([0, 1]);
});

it("offsets a continued reply by the cursor's persisted part index", () => {
  const located = locateLiveParts({
    parts: [text("c"), text("d")],
    anchors: [{ rawIndex: 0, partIndex: 4 }],
  });

  expect(located.map(({ partIndex }) => partIndex)).toEqual([4, 5]);
});

it("drops parts another reply left in the same chat message", () => {
  const located = locateLiveParts({
    parts: [text("old"), text("old"), text("new")],
    anchors: [{ rawIndex: 2, partIndex: 0 }],
  });

  expect(located).toEqual([{ partIndex: 0, part: text("new") }]);
});

it("replaces anchors at or after a newer cursor", () => {
  const anchors = appendLiveAnchor(
    [
      { rawIndex: 0, partIndex: 0 },
      { rawIndex: 3, partIndex: 3 },
    ],
    { rawIndex: 2, partIndex: 6 },
  );

  expect(anchors).toEqual([
    { rawIndex: 0, partIndex: 0 },
    { rawIndex: 2, partIndex: 6 },
  ]);
});

it("returns only the contiguous run above the persisted floor", () => {
  const tail = liveTail({
    located: [
      { partIndex: 1, part: text("persisted") },
      { partIndex: 2, part: text("a") },
      { partIndex: 3, part: text("b") },
      { partIndex: 5, part: text("gap") },
    ],
    floor: 2,
  });

  expect(tail.map(({ partIndex }) => partIndex)).toEqual([2, 3]);
});
