import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  isListPreviewed,
  LIST_PREVIEW_LIMIT,
  LIST_PREVIEW_SIZE,
  listPreviewOf,
} from "./listPreview.ts";

const items = (count: number) => Array.makeBy(count, (index) => index);

describe("listPreviewOf", () => {
  it("keeps every item up to the limit", () => {
    const all = items(LIST_PREVIEW_LIMIT);

    expect(isListPreviewed(all.length)).toBe(false);
    expect(listPreviewOf({ items: all, expanded: false })).toBe(all);
  });

  it("shows the first slice of a longer list until it is expanded", () => {
    const all = items(LIST_PREVIEW_LIMIT + 1);

    expect(isListPreviewed(all.length)).toBe(true);
    expect(listPreviewOf({ items: all, expanded: false })).toEqual(items(LIST_PREVIEW_SIZE));
    expect(listPreviewOf({ items: all, expanded: true })).toBe(all);
  });
});
