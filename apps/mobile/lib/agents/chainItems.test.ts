/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { TurnChainItem } from "./types";
import { mergeChainItems, persistedChainItems } from "./chainItems";

const reasoning = (partIndex: number, text: string, local: boolean): TurnChainItem => {
  const preview = {
    type: "reasoning" as const,
    text,
    headed: false,
    empty: false,
    hasDetail: true,
  };

  return { key: `message-1:${partIndex}`, partIndex, part: preview, preview, local };
};

it("prefers live items over persisted previews and handed-over items", () => {
  const merged = mergeChainItems(
    [reasoning(1, "bridged", true)],
    [reasoning(1, "persisted", false), reasoning(2, "persisted", false)],
    [reasoning(2, "live", true), reasoning(3, "live", true)],
  );

  expect(merged.map(({ partIndex, local }) => [partIndex, local])).toEqual([
    [1, false],
    [2, true],
    [3, true],
  ]);
});

it("maps persisted item rows and drops hidden previews", () => {
  const items = persistedChainItems([
    { id: "message-1:4", partIndex: 4, preview: { type: "tool-X", hidden: true, hasDetail: true } },
    { id: "message-1:2", partIndex: 2, preview: reasoning(2, "kept", false).preview },
  ]);

  expect(mergeChainItems(items).map(({ key }) => key)).toEqual(["message-1:2"]);
});
