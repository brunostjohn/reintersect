import type { ComponentProps } from "svelte";
import type { ViewReplyPage, ViewReplyRow, ViewResources } from "./types";
import { m } from "@reintersect/copy/messages";
import { connectViewReferenceKey } from "@reintersect/effect/schema/connectView";
import { colourMapBackgroundStyle, colourMapEdgeColour } from "@reintersect/ui/useEmojiColour";
import { render } from "svelte/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emojiColourMapOf } from "./reactionColourMaps";
import ViewerConversationHost from "./ViewerConversationHost.test.svelte";
import {
  CANARY_ASSET_ID,
  INTEGRATION_BLOCK_REPLIES,
  integrationBlockResources,
} from "./viewerBlockFixtures";
import {
  CALL_THREAD,
  CALLS_CONVERSATION,
  ENDED_CALL,
  LIVE_CALL,
  SCHEDULED_CALL,
  STORY_JOIN_URL,
  STORY_RECAP_PATH,
} from "./viewerCallFixtures";
import {
  BLOCK_REPLIES,
  CRAWLED_LINK,
  CRAWLED_PREVIEW,
  CRAWLED_WHY,
  PREVIEW_REPLIES,
  PREVIEW_RESOURCES,
  RICH_CONVERSATION,
  RICH_REPLIES,
  RICH_RESOURCES,
  SCREEN_STUDIO_EMBED,
  SCREEN_STUDIO_SHARE_ID,
  YOUTUBE_EMBED,
} from "./viewerContentFixtures";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import {
  AARON,
  ACTIVE_CIRCLE,
  CONVERSATION,
  CONVERSATION_REPLIES,
  DECISION,
  MARA,
  RESOLVED_EVENT,
} from "./viewerStoryFixtures";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));

const KEYED_AVATAR = "/connect/avatar/actor_mara/avatar-key";

const KEYED_TRACE = "/connect/asset/conn_story/asset-key/filetrace";

const KEYED_RESOURCES = {
  ...RICH_RESOURCES,
  files: {
    ...RICH_RESOURCES.files,
    filetrace: {
      kind: "image",
      name: "trace.png",
      mimeType: "image/png",
      size: 182_004,
      width: 1200,
      height: 800,
      url: KEYED_TRACE,
    },
  },
} satisfies ViewResources;

const KEYED_LINK_IMAGE = "/connect/link-image/conn_story/link-key/reply_crawled/web_page_release";

const KEYED_SCREEN_STUDIO = `/connect/screen-studio/conn_story/studio-key/reply_screen_studio/${SCREEN_STUDIO_SHARE_ID}`;

const KEYED_PREVIEW_RESOURCES = {
  ...PREVIEW_RESOURCES,
  references: {
    ...PREVIEW_RESOURCES.references,
    [connectViewReferenceKey(CRAWLED_LINK)]: {
      ...CRAWLED_LINK,
      kind: "page",
      preview: { ...CRAWLED_PREVIEW, image: { ...CRAWLED_PREVIEW.image, url: KEYED_LINK_IMAGE } },
    },
  },
  referenceWhy: {},
  screenStudio: {
    [SCREEN_STUDIO_SHARE_ID]: {
      videoUrl: `${KEYED_SCREEN_STUDIO}/video`,
      posterUrl: `${KEYED_SCREEN_STUDIO}/poster`,
    },
  },
} satisfies ViewResources;

const replyPage = (
  items: ReadonlyArray<ViewReplyRow>,
  { anchorId = null, resources = EMPTY_VIEWER_RESOURCES }: Partial<ViewReplyPage> = {},
): ViewReplyPage => ({
  items: [...items],
  previousCursor: null,
  nextCursor: null,
  anchorId,
  resources,
});

const renderBody = (props: Partial<ComponentProps<typeof ViewerConversationHost>> = {}) =>
  render(ViewerConversationHost, {
    props: {
      circle: ACTIVE_CIRCLE,
      conversation: RICH_CONVERSATION,
      pages: [replyPage(RICH_REPLIES, { resources: RICH_RESOURCES })],
      target: null,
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

describe("ViewerConversation on the server", () => {
  it("renders the post, its authors and every reply row of the prefetched page", () => {
    const body = renderBody();

    expect(body).toMatch(/<h1[^>]*>\s*Upgrade window for the 0\.25 replicator\s*<\/h1>/u);
    expect(body).toContain(MARA.name);
    expect(body).toContain(AARON.name);
    expect(body).toContain('id="reply-reply_rich"');
    expect(body).toContain('id="reply-reply_rich_image"');
    expect(body).toContain(" works for us.");
    expect(body).toContain("the graph after the patch.");
    expect(body).toContain(m.connect_viewer_reply_count({ count: RICH_CONVERSATION.replyCount }));
  });

  it("renders rich content through the viewer adapters, never a loading state", () => {
    const body = renderBody();

    expect(body).toContain("The replicator restarts cleanly after the sweep.");
    expect(body).toContain("0.25 rollout plan");
    expect(body).toContain("https://picsum.photos/seed/viewer-trace/1200/800?w=");
    expect(body).toMatch(/<img[^>]*src="https:\/\/picsum\.photos\/seed\/viewer-repro\/1200\/800"/u);
    expect(body).toContain(m.connect_viewer_slack_origin({ channel: "rocicorp-partners" }));
    expect(body).not.toContain(
      m.chat_archive_origin_line({ channel: "rocicorp-partners", provider: "slack" }),
    );
    expect(body).toContain(m.connect_viewer_reaction_label({ emoji: "🎉", count: 4 }));
    expect(body).not.toContain('aria-busy="true"');
    expect(body).not.toContain("connect-viewer-replies-loading");
    expect(body).not.toContain("run_internal");
  });

  it("names the chat origin from the provider-neutral table before the Slack one", () => {
    const resources = {
      ...RICH_RESOURCES,
      chat: { post_rich: { provider: "discord", originChannelName: "rocicorp-partners" } },
    } satisfies ViewResources;
    const body = renderBody({ pages: [replyPage(RICH_REPLIES, { resources })] });

    expect(body).toContain(m.connect_viewer_discord_origin({ channel: "rocicorp-partners" }));
    expect(body).not.toContain(m.connect_viewer_slack_origin({ channel: "rocicorp-partners" }));
  });

  it("paints every reaction chip's tint and coloured outline into the HTML", () => {
    const body = renderBody();
    const party = emojiColourMapOf("🎉");

    expect(party).toBeDefined();
    expect(body).toContain(`--emoji-edge: ${colourMapEdgeColour(party)}`);
    expect(body).toContain(colourMapBackgroundStyle(party));
    expect(body.match(/data-testid="connect-viewer-reaction"/gu)).toHaveLength(
      RICH_CONVERSATION.reactions.length,
    );
    expect(body).toContain(m.connect_viewer_reaction_label({ emoji: "👀", count: 24 }));
    expect(body).not.toContain("connect-viewer-reaction-names");
  });

  it("renders a crawled link's title, site, description and keyed poster", () => {
    const body = renderBody({
      pages: [replyPage(PREVIEW_REPLIES, { resources: KEYED_PREVIEW_RESOURCES })],
    });

    expect(body).toContain(CRAWLED_PREVIEW.title);
    expect(body).toContain(CRAWLED_PREVIEW.description);
    expect(body).toMatch(/>\s*example\.com\s*</u);
    expect(body).toContain(`src="https://api.test${KEYED_LINK_IMAGE}?w=768`);
    expect(body).toMatch(
      new RegExp(`srcset="https://api\\.test${KEYED_LINK_IMAGE}\\?w=\\d+&amp;f=avif \\d+w`, "u"),
    );
    expect(body).toContain('data-reference-block-branch="placeholder"');
  });

  it("paints a shared link's why line and page quote in place of its description", () => {
    const body = renderBody({
      pages: [replyPage(PREVIEW_REPLIES, { resources: PREVIEW_RESOURCES })],
    });

    expect(body).toContain("data-reference-why");
    expect(body).toContain(CRAWLED_WHY.line);
    expect(body).toContain(CRAWLED_WHY.quote);
    expect(body).not.toContain(CRAWLED_PREVIEW.description);
  });

  it("serves a Screen Studio embed's keyed poster with its play control, never its player", () => {
    const body = renderBody({
      pages: [replyPage(PREVIEW_REPLIES, { resources: KEYED_PREVIEW_RESOURCES })],
    });

    expect(body).toContain('data-embed="screenStudio"');
    expect(body).toContain(`src="https://api.test${KEYED_SCREEN_STUDIO}/poster"`);
    expect(body).toMatch(/<button[^>]*data-embed-play/u);
    expect(body).not.toContain(`${KEYED_SCREEN_STUDIO}/video`);
    expect(body).not.toContain("<video");
  });

  it("falls back to the Screen Studio link when the page does not carry the share", () => {
    const body = renderBody({
      pages: [
        replyPage(PREVIEW_REPLIES, {
          resources: { ...KEYED_PREVIEW_RESOURCES, screenStudio: {} },
        }),
      ],
    });

    expect(body).toContain('data-embed="screenStudio"');
    expect(body).toContain(`href="${SCREEN_STUDIO_EMBED.url}"`);
    expect(body).not.toContain(KEYED_SCREEN_STUDIO);
    expect(body).not.toMatch(/<button[^>]*data-embed-play/u);
  });

  it("renders tables and a live embed's poster, never its player", () => {
    const body = renderBody({ pages: [replyPage(BLOCK_REPLIES, { resources: RICH_RESOURCES })] });

    expect(body).toMatch(/<table[\s>]/u);
    expect(body).toMatch(/<th[^>]*>[\s\S]*?Step[\s\S]*?<\/th>/u);
    expect(body).toContain("Drain the sweep queue");
    expect(body).toContain("Mara Quinn");
    expect(body).toContain('data-embed="youtube"');
    expect(body).toContain("https://i.ytimg.com/vi/dQw4w9WgXcQ/");
    expect(body).toContain(YOUTUBE_EMBED.url);
    expect(body).not.toContain("<iframe");
    expect(body).not.toContain('aria-busy="true"');
  });

  it("renders a shared integration block read-only, with its keyed image and its counts", () => {
    const canary = `/connect/asset/conn_story/canary-key/${CANARY_ASSET_ID}`;
    const body = renderBody({
      pages: [
        replyPage(INTEGRATION_BLOCK_REPLIES, { resources: integrationBlockResources(canary) }),
      ],
    });

    expect(body).toContain("Canary has been healthy for 30 minutes.");
    expect(body).toContain("Open in Vercel");
    expect(body).not.toContain("Promote");
    expect(body).toContain(`src="https://api.test${canary}"`);
    expect(body).toContain(m.integration_blocks_interactive_choice_count({ count: 3 }));
    expect(body).toContain(m.integration_blocks_frame_attribution({ app: "Acme Deploys" }));
    expect(body).toContain(
      m.integration_blocks_frame_attribution_workspace({
        app: "Rocicorp Deploys",
        workspace: "Rocicorp",
      }),
    );
    expect(body).toContain("QA signed off on Friday.");
    expect(body).toContain("Ship after the Monday standup.");
    expect(body).toContain(m.common_labels_state_closed());
    expect(body).toContain("Checkout errors in eu-west are back to normal.");
    expect(body).not.toContain(m.integration_blocks_load_failed());
  });

  it("points keyed avatars and assets at the backend the browser calls", () => {
    const body = renderBody({
      conversation: {
        ...RICH_CONVERSATION,
        author: { ...RICH_CONVERSATION.author, avatarUrl: KEYED_AVATAR },
        resources: KEYED_RESOURCES,
      },
      pages: [replyPage(RICH_REPLIES, { resources: KEYED_RESOURCES })],
    });

    expect(body).toContain(`src="https://api.test${KEYED_AVATAR}"`);
    expect(body).toContain(`https://api.test${KEYED_TRACE}?w=`);
    expect(body).not.toMatch(/(?:src|srcset|href)="\/connect\/(?:asset|avatar)\//u);
  });

  it("serves every face as its final image or fallback, never an image hidden until hydration", () => {
    const body = renderBody({
      conversation: {
        ...RICH_CONVERSATION,
        author: { ...RICH_CONVERSATION.author, avatarUrl: KEYED_AVATAR },
        resources: KEYED_RESOURCES,
      },
      pages: [replyPage(RICH_REPLIES, { resources: KEYED_RESOURCES })],
    });

    expect(body).toContain(`src="https://api.test${KEYED_AVATAR}"`);
    expect(body).toMatch(
      /<span[^>]*data-face="fallback"[^>]*>(?:\s*<span[^>]*>)+\s*AB\s*<\/span>/u,
    );
    expect(body).not.toMatch(/<img[^>]*display:\s*none/u);
  });

  it("layers a workspace logo over its initials tile with a decorative alt", () => {
    const logo = "https://cdn.test/workspace-logo.png";
    const body = renderBody({ circle: { ...ACTIVE_CIRCLE, hostWorkspaceLogoUrl: logo } });
    const tile = new RegExp(
      `<span[^>]*role="img"[^>]*aria-label="${ACTIVE_CIRCLE.hostWorkspaceName}"[^>]*>(?:\\s*<span[^>]*>)+\\s*AC\\s*</span>\\s*</span>\\s*<img[^>]*src="${logo}"[^>]*>`,
      "u",
    );

    expect(body).toMatch(tile);
    expect(body).toMatch(new RegExp(`<img[^>]*src="${logo}"[^>]*alt=""`, "u"));
  });

  it("renders one conversion banner above the conversation, with the only start form", () => {
    const body = renderBody();
    const cta = body.match(/<button\b[^>]*data-testid="connect-viewer-cta"[^>]*>/gu) ?? [];

    expect(body.match(/data-testid="connect-viewer-conversion-banner"/gu)).toHaveLength(1);
    expect(body).toContain(
      m.connect_viewer_banner_story({
        workspace: ACTIVE_CIRCLE.hostWorkspaceName,
        nounPlural: "agents",
      }),
    );
    expect(cta).toHaveLength(1);
    expect(cta[0]).toContain(`aria-label="${m.connect_viewer_cta()}"`);
    expect(body).not.toContain("connect-viewer-cta-inline");
    expect(body.indexOf("connect-viewer-conversion-banner")).toBeLessThan(
      body.indexOf("connect-viewer-breadcrumb"),
    );
  });

  it("renders the decision card and conversation events", () => {
    const body = renderBody({
      conversation: CONVERSATION,
      pages: [replyPage([...CONVERSATION_REPLIES, RESOLVED_EVENT])],
    });

    expect(body).toContain('id="decision"');
    expect(body).toContain(DECISION.title);
    expect(body).toContain("Rocicorp ships the fix in 0.25.1 behind a flag.");
    expect(body).toContain(
      m.connect_viewer_decision_owners({ names: "Mara Quinn, Aaron Boodman" }),
    );
    expect(body).toContain(`id="event-${RESOLVED_EVENT.id}"`);
    expect(body).toContain(m.circles_event_resolved_conversation());
  });

  it("renders every shared call under the post, each under its call anchor", () => {
    const body = renderBody({
      conversation: CALLS_CONVERSATION,
      pages: [replyPage(CALL_THREAD)],
    });

    for (const callId of CALLS_CONVERSATION.callIds) expect(body).toContain(`id="call-${callId}"`);
    expect(body).toContain(m.calls_recap_block_heading_count({ count: 5 }));
    expect(body).toMatch(new RegExp(`<a[^>]*href="${STORY_JOIN_URL}"[^>]*>\\s*Join\\s*</a>`, "u"));
    expect(body.match(new RegExp(`href="${STORY_JOIN_URL}"`, "gu"))).toHaveLength(2);
    expect(body).toContain(ENDED_CALL.summary?.headline);
    expect(body).toContain(`href="${STORY_RECAP_PATH}"`);
    expect(body).toContain(m.connect_viewer_call_read_summary());
    expect(body).toContain(m.connect_viewer_call_cancelled());
    expect(body).toContain(m.connect_viewer_call_detached());
    expect(body).toContain(m.calls_recap_card_present_count({ count: LIVE_CALL.presentCount }));
    expect(body).toContain(SCHEDULED_CALL.title);
  });

  it("links call quotes to the call's viewer summary, never to the workspace's recap", () => {
    const body = renderBody({
      conversation: CALLS_CONVERSATION,
      pages: [replyPage(CALL_THREAD)],
    });
    const quoteLinks = Array.from(
      body.matchAll(/<a\b[^>]*\brei-quote-source\b[^>]*>/gu),
      ([tag]) => /\bhref="([^"]*)"/u.exec(tag)?.[1],
    );

    expect(quoteLinks).toEqual([STORY_RECAP_PATH, STORY_RECAP_PATH, STORY_RECAP_PATH]);
    expect(body).toContain("Retries are the main risk, so telemetry goes in first.");
    expect(body).toContain("The partner brief goes out Wednesday.");
    expect(body).toContain("Pricing stays where it is for the pilot.");
    expect(body).not.toMatch(/href="\/circles\//u);
  });

  it("prints call times in UTC on the server and the call events in the thread", () => {
    const body = renderBody({
      conversation: CALLS_CONVERSATION,
      pages: [replyPage(CALL_THREAD)],
    });

    expect(body).toContain(`Oct 8, 2026 · ${m.calls_format_duration_minutes({ minutes: 45 })}`);
    expect(body).toContain(m.calls_recap_event_started_call());
    expect(body).toContain(m.calls_recap_event_moved_call({ time: "Oct 8, 2026" }));
    expect(body).toMatch(
      new RegExp(
        `<a[^>]*href="${STORY_RECAP_PATH}"[^>]*>${m.calls_recap_event_call_ended()}</a>`,
        "u",
      ),
    );
  });

  it("puts the permalink target's row in the HTML under its fragment id", () => {
    const body = renderBody({
      pages: [replyPage(RICH_REPLIES, { anchorId: "reply_rich_image", resources: RICH_RESOURCES })],
      target: { kind: "reply", replyId: "reply_rich_image" },
    });

    expect(body).toContain('id="reply-reply_rich_image"');
    expect(body).toContain("the graph after the patch.");
    expect(body).not.toContain("connect-viewer-reply-missing");
    expect(body).not.toContain("data-viewer-veil");
  });

  it("marks the permalink target's row highlighted in the server HTML, and only that row", () => {
    const body = renderBody({
      pages: [replyPage(RICH_REPLIES, { anchorId: "reply_rich_image", resources: RICH_RESOURCES })],
      target: { kind: "reply", replyId: "reply_rich_image" },
    });

    expect(body).toMatch(/<div id="reply-reply_rich_image"[^>]*\bdata-permalink-target=""/u);
    expect(body.match(/\bdata-permalink-target=/gu)).toHaveLength(1);
  });

  it("highlights no row without a permalink", () => {
    expect(renderBody()).not.toContain("data-permalink-target");
  });

  it("ends at the post's reactions when the replies are left out", () => {
    const body = renderBody({ includeReplies: false });

    expect(body).toMatch(/<h1[^>]*>\s*Upgrade window for the 0\.25 replicator\s*<\/h1>/u);
    expect(body).toContain(m.connect_viewer_reaction_label({ emoji: "🎉", count: 4 }));
    expect(body).not.toContain(m.connect_viewer_activity());
    expect(body).not.toContain("data-separator-root");
    expect(body).not.toContain('id="reply-');
    expect(body).not.toContain("connect-viewer-composer-slot");
  });

  it("keeps the activity but drops the composer slot when the composer is off", () => {
    expect(renderBody()).toContain('data-testid="connect-viewer-composer-slot"');

    const body = renderBody({ composer: false });

    expect(body).toContain("data-separator-root");
    expect(body).toContain(m.connect_viewer_activity());
    expect(body).toContain('id="reply-reply_rich"');
    expect(body).not.toContain("connect-viewer-composer-slot");
  });

  it("prints reply dates in UTC so hydration keeps the same text", () => {
    const body = renderBody();

    expect(body).toContain('datetime="2026-09-26T09:00:00.000Z"');
    expect(body).toMatch(/>\s*Sep 26, 2026\s*<\/time>/u);
    expect(body).toMatch(/>\s*Sep 25, 2026\s*<\/time>/u);
  });
});
