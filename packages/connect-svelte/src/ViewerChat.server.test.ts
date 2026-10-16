import type { ComponentProps } from "svelte";
import type { ViewChatPage, ViewChatRow, ViewResources } from "./types";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ViewerChatHost from "./ViewerChatHost.test.svelte";
import { ENDED_CALL } from "./viewerCallFixtures";
import {
  AGENT_MESSAGE,
  CHAT_CONVERSATION,
  CHAT_RESOURCES,
  CHAT_ROWS,
  CONVERSATION_CHAT_ROWS,
  DECIDED_CHAT_CONVERSATION,
  MANY_CHAT_ROWS,
  OPENING_MESSAGE,
  PHOTOS_MESSAGE,
  REPLY_MESSAGE,
  STALL_TOPIC,
  UPGRADE_ANCHOR,
  UPGRADE_TOPIC,
} from "./viewerChatStoryFixtures";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import { ACTIVE_CIRCLE, DECISION, DISCONNECTED_CIRCLE } from "./viewerStoryFixtures";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));

const ENTERING = "[@media(scripting:enabled)]:invisible";

const KEYED_PHOTO = "/connect/asset/conn_story/asset-key/chat_photo_1";

const KEYED_RESOURCES = {
  ...CHAT_RESOURCES,
  files: {
    ...CHAT_RESOURCES.files,
    chat_photo_1: {
      kind: "image",
      name: "lag-graph.png",
      mimeType: "image/png",
      size: 182_004,
      width: 1200,
      height: 900,
      url: KEYED_PHOTO,
      variants: [
        { width: 640, format: "avif", url: `${KEYED_PHOTO}?w=640&f=avif` },
        { width: 640, format: "webp", url: `${KEYED_PHOTO}?w=640&f=webp` },
      ],
    },
  },
} satisfies ViewResources;

const chatPage = (
  items: ReadonlyArray<ViewChatRow>,
  { resources = CHAT_RESOURCES, ...page }: Partial<ViewChatPage> = {},
): ViewChatPage => ({
  items: [...items],
  previousCursor: null,
  nextCursor: null,
  anchorId: null,
  resources,
  ...page,
});

const renderBody = (props: Partial<ComponentProps<typeof ViewerChatHost>> = {}) =>
  render(ViewerChatHost, {
    props: {
      circle: ACTIVE_CIRCLE,
      pages: [chatPage(CHAT_ROWS)],
      target: null,
      fetch: vi.fn<typeof globalThis.fetch>(),
      browser: false,
      ...props,
    },
  }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const listTag = (body: string) => /<div[^>]*\bdata-viewer-list=""[^>]*>/u.exec(body)?.[0] ?? "";

const rowIds = (body: string) =>
  Array.from(body.matchAll(/\bdata-message-id="([^"]+)"/gu), ([, id]) => id);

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

describe("ViewerChat on the server", () => {
  it("renders the circle bar with both tabs in place of the circle header", () => {
    const body = renderBody();

    expect(body).toContain('data-testid="connect-viewer-circle-bar"');
    expect(body).toMatch(new RegExp(`<h1[^>]*>\\s*${ACTIVE_CIRCLE.circleName}\\s*</h1>`, "u"));
    expect(body).toMatch(
      /<a href="\/connect\/conn_story\/key_story"[^>]*aria-current="page"[^>]*>\s*Chat\s*<\/a>/u,
    );
    expect(body).toMatch(
      /<a href="\/connect\/conn_story\/key_story\/conversations"[^>]*>\s*Conversations\s*<\/a>/u,
    );
    expect(body).not.toContain('data-testid="connect-viewer-header"');
    expect(body.match(/data-testid="connect-viewer-conversion-banner"/gu)).toHaveLength(1);
  });

  it("renders every message of the prefetched window under its fragment id", () => {
    const body = renderBody();

    for (const row of CHAT_ROWS) {
      if (row.kind === "message") expect(body).toContain(`id="chat-${row.messageId}"`);
    }
    expect(body).toContain("Morning. The TTL sweep stalled the cache again overnight.");
    expect(body).toContain(`id="entry-${UPGRADE_ANCHOR.id}"`);
    expect(body).not.toContain('aria-busy="true"');
    expect(body).not.toContain("connect-viewer-chat-loading");
  });

  it("hides the list until it has landed on the newest message, only when scripts run", () => {
    expect(listTag(renderBody())).toContain(ENTERING);
  });

  it("serves the linked message's row marked, and shows the list straight away", () => {
    const body = renderBody({
      pages: [chatPage(CHAT_ROWS, { anchorId: REPLY_MESSAGE.messageId })],
      target: REPLY_MESSAGE.messageId,
    });

    expect(body).toMatch(
      new RegExp(`<div id="chat-${REPLY_MESSAGE.messageId}"[^>]*\\bdata-permalink-target=""`, "u"),
    );
    expect(body.match(/\bdata-permalink-target=/gu)).toHaveLength(1);
    expect(listTag(body)).not.toContain(ENTERING);
    expect(body).not.toContain("connect-viewer-chat-message-missing");
  });

  it("says a linked message is not available and opens the chat on its newest message", () => {
    const body = renderBody({ target: "message_gone" });

    expect(body).toContain(m.connect_viewer_chat_message_missing());
    expect(body).not.toContain("data-permalink-target");
    expect(listTag(body)).toContain(ENTERING);
  });

  it("serves the last hundred rows of a long window, newest included", () => {
    const body = renderBody({ pages: [chatPage(MANY_CHAT_ROWS)] });
    const ids = rowIds(body);

    expect(ids).toHaveLength(100);
    expect(ids[0]).toBe("message_many_40");
    expect(ids.at(-1)).toBe("message_many_139");
  });

  it("prints days and times in UTC so hydration keeps the same text", () => {
    const body = renderBody();

    expect(body).toMatch(/>\s*Saturday, September 26, 2026\s*<\/time>/u);
    expect(body).toMatch(/>\s*Sunday, September 27, 2026\s*<\/time>/u);
    expect(body).toContain(`datetime="${OPENING_MESSAGE.createdAt}"`);
    expect(body).toMatch(/>\s*Sep 26, 2026\s*<\/time>/u);
    expect(body.match(/data-testid="connect-viewer-chat-day"/gu)).toHaveLength(2);
  });

  it("groups a message under the same author's message above it", () => {
    const body = renderBody({ pages: [chatPage([OPENING_MESSAGE, PHOTOS_MESSAGE])] });

    expect(body.match(/data-testid="connect-viewer-chat-row"/gu)).toHaveLength(2);
    expect(
      body.match(new RegExp(`>\\s*${OPENING_MESSAGE.author.name}\\s*</p>`, "gu")),
    ).toHaveLength(1);
  });

  it("links a message's conversation where the stream switches to it", () => {
    const body = renderBody();
    const chips = body.match(/data-testid="connect-viewer-chat-topic"/gu);

    expect(chips).toHaveLength(2);
    expect(body).toContain(`href="${STALL_TOPIC.viewerPath}"`);
    expect(body).toContain(
      `aria-label="${m.connect_viewer_chat_conversation_open({ title: STALL_TOPIC.title })}"`,
    );
  });

  it("renders an older conversation as a card that opens its page", () => {
    const body = renderBody();

    expect(body).toContain('data-testid="connect-viewer-chat-anchor"');
    expect(body).toMatch(
      new RegExp(
        `<a href="${UPGRADE_TOPIC.viewerPath}"[^>]*>\\s*${UPGRADE_TOPIC.title}\\s*</a>`,
        "u",
      ),
    );
    expect(body).toContain(UPGRADE_ANCHOR.excerpt);
    expect(body).toContain(m.connect_viewer_reply_count({ count: UPGRADE_ANCHOR.replyCount }));
  });

  it("renders a call in the stream as its card", () => {
    const body = renderBody();

    expect(body).toContain(`data-call-id="${ENDED_CALL.id}"`);
    expect(body).toContain(`id="call-${ENDED_CALL.id}"`);
  });

  it("renders the reply line as a link to the original", () => {
    const body = renderBody();

    expect(body).toMatch(
      new RegExp(
        `data-testid="connect-viewer-chat-reply-line"[\\s\\S]*?<a href="${OPENING_MESSAGE.viewerPath.replace("?", "\\?")}"`,
        "u",
      ),
    );
    expect(body).toContain(m.connect_viewer_chat_reply_unavailable());
  });

  it("renders photos as pictures from the keyed variants, and files after them", () => {
    const body = renderBody({ pages: [chatPage(CHAT_ROWS, { resources: KEYED_RESOURCES })] });

    expect(body).toContain('data-album="trio"');
    expect(body).toContain(
      `<source type="image/avif" srcset="https://api.test${KEYED_PHOTO}?w=640&amp;f=avif 640w"`,
    );
    expect(body).toMatch(
      new RegExp(`<a href="https://api\\.test${KEYED_PHOTO}"[^>]*target="_blank"`, "u"),
    );
    expect(body).toContain("incident-report.pdf");
    expect(body).not.toMatch(/(?:src|srcset|href)="\/connect\/asset\//u);
  });

  it("draws Reintersect's own message with the same text styling as the dashboard", () => {
    const body = renderBody({ pages: [chatPage([AGENT_MESSAGE])] });
    const author = /<p class="[^"]*">\s*Reintersect\s*<\/p>/u.exec(body)?.[0];
    const content = /<div[^>]*data-testid="connect-viewer-content"[^>]*>/u.exec(body)?.[0];

    expect(author).toContain("font-semibold");
    expect(author).not.toContain("text-muted-foreground");
    expect(content).toContain("text-base");
    expect(content).not.toContain("text-muted-foreground");
  });

  it("uses compact reaction chips in chat messages", () => {
    const body = renderBody({ pages: [chatPage([REPLY_MESSAGE])] });
    const chips = [...body.matchAll(/<button[^>]*data-testid="connect-viewer-reaction"[^>]*>/gu)];

    expect(chips.length).toBeGreaterThan(0);
    for (const [chip] of chips) {
      expect(chip).toContain("min-h-6");
    }
  });

  it("shows the reply slot under the chat, and none in an archive", () => {
    expect(renderBody()).toContain(m.connect_viewer_chat_slot_slack());

    const archive = renderBody({ circle: DISCONNECTED_CIRCLE, archived: true });

    expect(archive).not.toContain("connect-viewer-chat-reply-slot");
    expect(archive).toContain('data-testid="connect-viewer-disconnected"');
    expect(archive).not.toContain("connect-viewer-cta");
  });

  it("says so when the chat has no messages", () => {
    const body = renderBody({ pages: [chatPage([], { resources: EMPTY_VIEWER_RESOURCES })] });

    expect(body).toContain(m.connect_viewer_chat_empty());
    expect(body).not.toContain("data-viewer-list");
  });
});

describe("ViewerChatConversation on the server", () => {
  const conversationBody = (props: Partial<ComponentProps<typeof ViewerChatHost>> = {}) =>
    renderBody({
      conversation: CHAT_CONVERSATION,
      pages: [chatPage(CONVERSATION_CHAT_ROWS)],
      ...props,
    });

  it("renders the title, who started it and its messages from the first one", () => {
    const body = conversationBody();

    expect(body).toMatch(new RegExp(`<h1[^>]*>\\s*${CHAT_CONVERSATION.title}\\s*</h1>`, "u"));
    expect(body).toContain(
      m.connect_viewer_chat_started_by({ name: CHAT_CONVERSATION.author.name }),
    );
    expect(body).toMatch(/>\s*September 26, 2026\s*<\/time>/u);
    expect(rowIds(body)).toStrictEqual(
      CONVERSATION_CHAT_ROWS.flatMap((row) => (row.kind === "message" ? [row.messageId] : [])),
    );
    expect(listTag(body)).not.toContain(ENTERING);
    expect(body).toContain('data-testid="connect-viewer-breadcrumb"');
  });

  it("leaves out the conversation chip, where it stands and the status", () => {
    const body = conversationBody();

    expect(body).not.toContain("connect-viewer-chat-topic");
    expect(body).not.toContain("connect-viewer-chat-conversation-stands");
    expect(body).not.toContain("connect-viewer-chat-conversation-status");
  });

  it("shows the Decision card when the conversation has one", () => {
    const body = conversationBody({ conversation: DECIDED_CHAT_CONVERSATION });

    expect(body).toContain('id="decision"');
    expect(body).toContain(DECISION.title);
  });

  it("ends with the reply slot once the last message is loaded", () => {
    expect(conversationBody()).toContain('data-testid="connect-viewer-chat-reply-slot"');
    expect(
      conversationBody({ pages: [chatPage(CONVERSATION_CHAT_ROWS, { nextCursor: "next" })] }),
    ).not.toContain("connect-viewer-chat-reply-slot");
    expect(conversationBody({ archived: true })).not.toContain("connect-viewer-chat-reply-slot");
  });
});
