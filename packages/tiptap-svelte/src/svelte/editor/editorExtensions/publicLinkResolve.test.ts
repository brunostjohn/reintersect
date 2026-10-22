import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { describe, expect, it, vi } from "vitest";
import { isPublicLinkUrl, isResolvablePublicLinkUrl, resolvePastedLink } from "./publicLinkResolve";

const TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";
const SHARE = "https://shared.reintersect.com";
const LOCAL_SHARE = "http://localhost:5175";
const POST_URL = "https://app.reintersect.com/circles/eng/conversation/post_1";

const AGENT_URL = "https://app.reintersect.com/agents/agent_1";

const fullAgent = {
  provider: "reintersect" as const,
  kind: "agent" as const,
  access: "full" as const,
  identifier: "agent_1",
  url: AGENT_URL,
  title: "Pricing research",
  description: null,
  summary: null,
  lastActivityAt: null,
  ownerMemberId: "member_1",
  messageCount: 4,
};

const fullPost = {
  provider: "reintersect" as const,
  kind: "post" as const,
  access: "full" as const,
  identifier: "post_1",
  url: POST_URL,
  title: "Pricing review",
  description: null,
  circleId: "circle_1",
  circleName: "Eng",
  circleSlug: "eng",
  circleEmoji: null,
  authorMemberId: null,
  authorName: null,
  replyCount: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  lastActivityAt: null,
  decision: null,
};

const adapterWith = (overrides: Partial<ExternalReferenceAdapter>): ExternalReferenceAdapter => ({
  resolve: vi.fn(() => Promise.reject(new Error("Unexpected lookup"))),
  scopeKey: () => "workspace-1",
  settingsHref: () => undefined,
  accountSettingsHref: () => undefined,
  shareOrigins: [LOCAL_SHARE],
  ...overrides,
});

describe("isResolvablePublicLinkUrl", () => {
  it.each([
    `${SHARE}/post/${TOKEN}`,
    `${SHARE}/decision/${TOKEN}`,
    `${SHARE}/chat/${TOKEN}`,
    `${SHARE}/post/${TOKEN}/`,
    `${SHARE}/post/${TOKEN}?utm_source=slack`,
    `${LOCAL_SHARE}/decision/${TOKEN}`,
  ])("recognises %s", (url) => {
    expect(isResolvablePublicLinkUrl(url, [LOCAL_SHARE])).toBe(true);
  });

  it.each([
    ["a chat message link", `${SHARE}/message/${TOKEN}`],
    ["an embed", `${SHARE}/embed/post/${TOKEN}`],
    ["a preview image", `${SHARE}/post/${TOKEN}/og.png`],
    ["a file", `${SHARE}/public-links/${TOKEN}/files/file_1`],
    ["a recap share link", `${SHARE}/call/${TOKEN}`],
    ["a malformed token", `${SHARE}/post/not-a-token`],
    ["another host", `https://example.com/post/${TOKEN}`],
    ["an app link", `https://app.reintersect.com/post/${TOKEN}`],
  ])("ignores %s", (_case, url) => {
    expect(isResolvablePublicLinkUrl(url, [LOCAL_SHARE])).toBe(false);
  });

  it("ignores a local share origin the host did not list", () => {
    expect(isResolvablePublicLinkUrl(`${LOCAL_SHARE}/post/${TOKEN}`, [])).toBe(false);
  });
});

describe("isPublicLinkUrl", () => {
  it("needs a host that can resolve public links", () => {
    const url = `${SHARE}/post/${TOKEN}`;

    expect(isPublicLinkUrl(adapterWith({}), url)).toBe(false);
    expect(isPublicLinkUrl(adapterWith({ resolvePublicLinkShare: vi.fn() }), url)).toBe(true);
    expect(isPublicLinkUrl(undefined, url)).toBe(false);
  });
});

describe("resolvePastedLink", () => {
  it("answers the chip of the post a public link names", async () => {
    const adapter = adapterWith({ resolvePublicLinkShare: vi.fn(() => Promise.resolve(fullPost)) });

    await expect(resolvePastedLink(adapter, `${SHARE}/post/${TOKEN}`)).resolves.toMatchObject({
      provider: "reintersect",
      identifier: "post:post_1",
      url: POST_URL,
      title: "Pricing review",
    });
    expect(adapter.resolvePublicLinkShare).toHaveBeenCalledExactlyOnceWith(
      `${SHARE}/post/${TOKEN}`,
    );
  });

  it("answers the chip of the agent chat a chat link names", async () => {
    const adapter = adapterWith({
      resolvePublicLinkShare: vi.fn(() => Promise.resolve(fullAgent)),
    });

    await expect(resolvePastedLink(adapter, `${SHARE}/chat/${TOKEN}`)).resolves.toMatchObject({
      provider: "reintersect",
      identifier: "agent:agent_1",
      url: AGENT_URL,
      title: "Pricing research",
    });
  });

  it("answers nothing when the link is not one the member can open", async () => {
    const adapter = adapterWith({
      resolvePublicLinkShare: vi.fn(() => Promise.reject(new Error("not found"))),
    });

    await expect(resolvePastedLink(adapter, `${SHARE}/decision/${TOKEN}`)).resolves.toBeUndefined();
  });

  it("leaves a chat message link and a recap share link to the call lookup", async () => {
    const adapter = adapterWith({
      resolvePublicLinkShare: vi.fn(() => Promise.resolve(fullPost)),
      resolveCallShare: vi.fn(() => Promise.reject(new Error("not found"))),
    });

    await expect(resolvePastedLink(adapter, `${SHARE}/message/${TOKEN}`)).resolves.toBeUndefined();
    await expect(resolvePastedLink(adapter, `${SHARE}/call/${TOKEN}`)).resolves.toBeUndefined();
    expect(adapter.resolvePublicLinkShare).not.toHaveBeenCalled();
    expect(adapter.resolveCallShare).toHaveBeenCalledExactlyOnceWith(`${SHARE}/call/${TOKEN}`);
  });
});
