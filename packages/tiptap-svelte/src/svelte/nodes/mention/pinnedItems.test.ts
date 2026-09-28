import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getMentionPinnedItems,
  type MentionPinnedItem,
  matchPinnedItems,
  setMentionPinnedItems,
  useOptionalMentionPinnedItems,
} from "./pinnedItems";

const { contexts, getContext, setContext } = vi.hoisted(() => {
  const contextValues = new Map<symbol, unknown>();
  return {
    contexts: contextValues,
    getContext: vi.fn((key: symbol) => contextValues.get(key)),
    setContext: vi.fn((key: symbol, value: unknown) => contextValues.set(key, value)),
  };
});

vi.mock("svelte", () => ({ getContext, setContext }));

const reintersect: MentionPinnedItem = {
  id: "reintersect",
  type: "reintersect",
  text: "Reintersect",
  keywords: ["rei", "agent"],
};

const helper: MentionPinnedItem = {
  id: "helper",
  type: "person",
  text: "Helper",
  keywords: [],
};

describe("matchPinnedItems", () => {
  it("matches every item for an empty query", () => {
    expect(matchPinnedItems([reintersect, helper], "")).toEqual([reintersect, helper]);
    expect(matchPinnedItems([reintersect, helper], "  ")).toEqual([reintersect, helper]);
  });

  it("matches a prefix of the text", () => {
    expect(matchPinnedItems([reintersect, helper], "reinter")).toEqual([reintersect]);
  });

  it("matches a prefix of any keyword", () => {
    expect(matchPinnedItems([reintersect, helper], "ag")).toEqual([reintersect]);
  });

  it("ignores case", () => {
    expect(matchPinnedItems([reintersect, helper], "REI")).toEqual([reintersect]);
    expect(matchPinnedItems([reintersect, helper], "hElP")).toEqual([helper]);
  });

  it("matches nothing when no text or keyword starts with the query", () => {
    expect(matchPinnedItems([reintersect, helper], "sect")).toEqual([]);
    expect(matchPinnedItems([reintersect, helper], "zed")).toEqual([]);
  });
});

describe("mention pinned items context", () => {
  beforeEach(() => {
    contexts.clear();
  });

  it("returns the configured pinned items", () => {
    const pinned = { items: [reintersect] };

    setMentionPinnedItems(pinned);

    expect(useOptionalMentionPinnedItems()).toBe(pinned);
    expect(getMentionPinnedItems(contexts)).toBe(pinned);
  });

  it("returns undefined without a provider", () => {
    expect(useOptionalMentionPinnedItems()).toBeUndefined();
    expect(getMentionPinnedItems(contexts)).toBeUndefined();
  });
});
