import type { ComponentProps } from "svelte";
import type { ViewConversationPage } from "./types";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ViewerIndexHost from "./ViewerIndexHost.test.svelte";
import { LINKED_PREVIEW_SUMMARY, RICH_CONVERSATION, RICH_RESOURCES } from "./viewerContentFixtures";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import {
  ACTIVE_CIRCLE,
  CONVERSATIONS,
  DECIDED_SUMMARY,
  DECISION,
  DISCONNECTED_CIRCLE,
  LONG_PREVIEW_SUMMARY,
  UNANSWERED_SUMMARY,
} from "./viewerStoryFixtures";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));

const RICH_SUMMARY = {
  ...LONG_PREVIEW_SUMMARY,
  id: "post_rich",
  title: RICH_CONVERSATION.title,
  preview: RICH_CONVERSATION.content,
};

const indexPage = (
  items: ViewConversationPage["items"],
  resources = EMPTY_VIEWER_RESOURCES,
): ViewConversationPage => ({
  items,
  newerCursor: null,
  olderCursor: null,
  anchorId: null,
  resources,
});

const renderBody = (props: Partial<ComponentProps<typeof ViewerIndexHost>> = {}) =>
  render(ViewerIndexHost, {
    props: {
      circle: ACTIVE_CIRCLE,
      pages: [indexPage(CONVERSATIONS)],
      fetch: vi.fn<typeof globalThis.fetch>(),
      browser: false,
      ...props,
    },
  }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const invalidPlacements = () =>
  vi
    .mocked(console.error)
    .mock.calls.filter(([message]) => String(message).includes("node_invalid_placement_ssr"));

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  const placements = invalidPlacements();

  vi.restoreAllMocks();
  expect(placements).toStrictEqual([]);
});

describe("ViewerIndex on the server", () => {
  it("renders every conversation of the prefetched page with its permalink id", () => {
    const body = renderBody();

    for (const conversation of CONVERSATIONS) {
      expect(body).toContain(conversation.title);
      expect(body).toContain(`id="post-${conversation.id}"`);
      expect(body).toContain(conversation.author.name);
    }

    expect(body).not.toContain("posted...");
  });

  it("renders the circle header, previews, decisions and reply counts", () => {
    const body = renderBody();

    expect(body).toContain(ACTIVE_CIRCLE.circleName);
    expect(body).toContain(
      "Staging goes first on Tuesday, then production after the smoke tests pass.",
    );
    expect(body).toContain(UNANSWERED_SUMMARY.title);
    expect(body).toContain(DECISION.title);
    expect(body).toContain(m.connect_viewer_reply_count({ count: DECIDED_SUMMARY.replyCount }));
    expect(body).toContain(m.connect_viewer_reaction_label({ emoji: "👀", count: 3 }));
  });

  it("renders one conversion banner with the only start form above the circle header", () => {
    const body = renderBody();
    const cta = body.match(/<button\b[^>]*data-testid="connect-viewer-cta"[^>]*>/gu) ?? [];

    expect(body.match(/data-testid="connect-viewer-conversion-banner"/gu)).toHaveLength(1);
    expect(body).toContain(m.connect_viewer_banner_title());
    expect(body).toContain(
      m.connect_viewer_banner_story({
        workspace: ACTIVE_CIRCLE.hostWorkspaceName,
        nounPlural: "agents",
      }),
    );
    expect(cta).toHaveLength(1);
    expect(cta[0]).toContain('type="submit"');
    expect(body).toMatch(/<form\b[^>]*method="POST"[^>]*action="#"/u);
    expect(cta[0]).toContain(`aria-label="${m.connect_viewer_cta()}"`);

    const describedBy = cta[0]?.match(/aria-describedby="([^"]+)"/u)?.[1];

    expect(describedBy).toBeDefined();
    expect(body).toMatch(
      new RegExp(`<p id="${describedBy}"[^>]*>${m.connect_viewer_banner_free()}</p>`, "u"),
    );
    expect(body.indexOf("connect-viewer-masthead")).toBeLessThan(
      body.indexOf("connect-viewer-conversion-banner"),
    );
    expect(body.indexOf("connect-viewer-conversion-banner")).toBeLessThan(
      body.indexOf("connect-viewer-header"),
    );
  });

  it("shows the archive notice instead of the banner once the connection has ended", () => {
    const body = renderBody({ circle: DISCONNECTED_CIRCLE });

    expect(body).toContain('data-testid="connect-viewer-disconnected"');
    expect(body).not.toContain("connect-viewer-conversion-banner");
    expect(body).not.toContain('data-testid="connect-viewer-cta"');
  });

  it("lays the rows out in normal flow with no loading or skeleton markup", () => {
    const body = renderBody();

    expect(body).toContain('data-viewer-layout="flow"');
    expect(body).not.toContain('aria-busy="true"');
    expect(body).not.toContain("connect-viewer-index-loading");
    expect(body).not.toContain("shimmer-block");
    expect(body).not.toContain("data-viewer-veil");
  });

  it("serves each preview's clip with its CSS-driven fade, before any measurement", () => {
    const clips = renderBody().match(/<div[^>]*\bclass="preview-clip\b[^"]*"[^>]*>/gu) ?? [];

    expect(clips).toHaveLength(CONVERSATIONS.length);
    for (const clip of clips) {
      expect(clip).toContain("max-h-[150px]");
      expect(clip).not.toContain("data-overflowing");
    }
  });

  it("prints each post date in UTC so hydration keeps the same text", () => {
    const body = renderBody();

    expect(body).toContain(`datetime="${DECIDED_SUMMARY.createdAt}"`);
    expect(body).toMatch(/>\s*Sep 26, 2026\s*<\/time>/u);
  });

  it("resolves rich previews from the page's resources", () => {
    const body = renderBody({ pages: [indexPage([RICH_SUMMARY], RICH_RESOURCES)] });

    expect(body).toContain("Looping in");
    expect(body).toContain("0.25 rollout plan");
    expect(body).toContain("https://picsum.photos/seed/viewer-trace/1200/800?w=");
    expect(body).toMatch(/<img[^>]*src="https:\/\/picsum\.photos\/seed\/viewer-repro\/1200\/800"/u);
  });

  it("keeps a preview's links, mentions and reference chips outside the card's link", () => {
    const body = renderBody({ pages: [indexPage([LINKED_PREVIEW_SUMMARY], RICH_RESOURCES)] });

    expect(body).toContain('href="https://www.example.com/runbook"');
    expect(body).toContain("0.25 rollout plan");
    expect(body).toContain("https://github.com/acme/repo/pull/123");
    expect(body).toMatch(
      /<h2[^>]*><a[^>]*href="\/connect\/conn_story\/key_story\/c\/post_linked"[^>]*>\s*Runbook for the Thursday upgrade\s*<\/a><\/h2>/u,
    );
  });
});
