import { describe, expect, it, vi } from "vitest";
import { parseMentionLink, resolveCachedOrComplete } from "./mentionLinks";

const ORIGINS = [
  "https://app.reintersect.com",
  "https://dashboard.local.reintersect.localhost:1355",
];

describe("parseMentionLink", () => {
  it.each([
    ["https://app.reintersect.com/people/member-1", { kind: "person", personId: "member-1" }],
    ["https://app.reintersect.com/circles/product/", { kind: "circle", teamSlug: "product" }],
    [
      "https://app.reintersect.com/circles/product/conversation/post-1",
      { kind: "conversation", postId: "post-1", teamSlug: "product" },
    ],
    [
      "https://dashboard.local.reintersect.localhost:1355/circles/general",
      { kind: "circle", teamSlug: "general" },
    ],
    [
      "https://app.reintersect.com/agents/conversation-1",
      { kind: "agentConversation", conversationId: "conversation-1" },
    ],
  ])("parses %s", (href, expected) => {
    expect(parseMentionLink(new URL(href), ORIGINS)).toEqual(expected);
  });

  it.each([
    "https://example.com/circles/product",
    "https://fake.reintersect.com/circles/product",
    "https://user@app.reintersect.com/circles/product",
    "https://app.reintersect.com/circles/product/conversation/post-1#reply-reply-1",
    "https://app.reintersect.com/circles/product?tab=all",
    "https://app.reintersect.com/circles/product/decisions/decision-1",
    "https://app.reintersect.com/circles/product/conversation",
    "https://app.reintersect.com/people/member%2Fone",
    "https://app.reintersect.com/agents/agent-1/events",
  ])("rejects %s", (href) => {
    expect(parseMentionLink(new URL(href), ORIGINS)).toBeUndefined();
  });
});

describe("resolveCachedOrComplete", () => {
  it("resolves from the local snapshot without waiting for completeness", async () => {
    const read = vi.fn(() => Promise.resolve("cached"));

    await expect(
      resolveCachedOrComplete({
        read,
        resolve: (value) => `${value} mention`,
      }),
    ).resolves.toBe("cached mention");
    expect(read).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledWith();
  });

  it("waits for a complete result when the local snapshot cannot resolve", async () => {
    const read = vi.fn((options) =>
      Promise.resolve({ label: options?.type === "complete" ? "current" : undefined }),
    );

    await expect(
      resolveCachedOrComplete({
        read,
        resolve: (value) => value.label,
      }),
    ).resolves.toBe("current");
    expect(read.mock.calls).toEqual([[], [{ type: "complete" }]]);
  });

  it("preserves absence after the complete result", async () => {
    const read = vi.fn(() => Promise.resolve(undefined));

    await expect(
      resolveCachedOrComplete({
        read,
        resolve: (value) => value,
      }),
    ).resolves.toBeUndefined();
    expect(read.mock.calls).toEqual([[], [{ type: "complete" }]]);
  });
});
