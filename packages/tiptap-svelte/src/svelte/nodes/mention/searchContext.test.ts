import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMentionAdapter, setMentionAdapter, useMentionAdapter } from "./searchContext";

const { contexts, getContext, setContext } = vi.hoisted(() => {
  const contextValues = new Map<symbol, unknown>();
  return {
    contexts: contextValues,
    getContext: vi.fn((key: symbol) => contextValues.get(key)),
    setContext: vi.fn((key: symbol, value: unknown) => contextValues.set(key, value)),
  };
});

vi.mock("svelte", () => ({ getContext, setContext }));

describe("mention adapter context", () => {
  beforeEach(() => {
    contexts.clear();
  });

  it("returns the configured host adapter", () => {
    const adapter = {
      search: vi.fn(async () => []),
      imageResolver: vi.fn((image?: string | null) => image ?? undefined),
    };

    setMentionAdapter(adapter);

    expect(useMentionAdapter()).toBe(adapter);
    expect(getMentionAdapter(contexts)).toBe(adapter);
  });

  it("fails clearly when the host adapter is missing", () => {
    expect(() => useMentionAdapter()).toThrow(
      "useMentionAdapter must be used beneath setMentionAdapter",
    );
  });
});
