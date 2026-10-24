import type { PublicLinkWire } from "./types";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import PublicLinkViewHost from "./PublicLinkViewHost.test.svelte";
import { PUBLIC_CHAT_STORY_FIXTURES } from "./publicChatStoryFixture";

const page = vi.hoisted(() => {
  const token = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  return {
    url: new URL(`https://shared.reintersect.com/conversation/${token}`),
    params: { kind: "conversation", token },
  };
});

vi.mock("$app/state", () => ({ page }));

const {
  message,
  messageReply,
  messageFromReintersect,
  messageWithoutText,
  conversation,
  conversationFromPost,
  conversationDiscussing,
  longConversation,
  emptyConversation,
  outcome,
  outcomeDecided,
  outcomeWaiting,
} = PUBLIC_CHAT_STORY_FIXTURES;

const ROW = 'data-testid="connect-viewer-chat-row"';

const FIRST_WINDOW_ROWS = 100;

const EVENT = 'data-testid="public-chat-event"';

const renderBody = (link: PublicLinkWire) =>
  render(PublicLinkViewHost, { props: { link } }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const headingOf = (body: string) => /<h1[^>]*>([\s\S]*?)<\/h1>/u.exec(body)?.[1]?.trim();

const count = (body: string, marker: string) => body.split(marker).length - 1;

const testId = (id: string) => `data-testid="${id}"`;

describe("public chat conversation view on the server", () => {
  it("renders the whole conversation: heading, outcome, every message and the moments between", () => {
    const body = renderBody(conversation);

    expect(headingOf(body)).toBe(conversation.payload.card.title);
    expect(body).toContain('data-shape="whole"');
    expect(body).toContain('data-viewer-list=""');
    expect(body).toContain(testId("public-conversation-stands"));
    expect(body).toContain(testId("public-conversation-agreed"));
    expect(count(body, ROW)).toBe(7);
    expect(count(body, EVENT)).toBe(4);
    expect(body).toContain(testId("connect-viewer-chat-day"));
    expect(body).toContain('data-inset="false"');
    expect(body).not.toContain('data-inset="true"');
    expect(body).toContain("Legal signed off this morning.");
    expect(body).toContain('id="chat-message_copy"');
    expect(body).toContain('href="#chat-message_ship_day"');
    expect(body).toContain(m.connect_viewer_chat_reply_unavailable());
    expect(body).toContain(testId("connect-viewer-chat-card"));
    expect(body).toContain("Update the pricing table");
    expect(body).not.toContain(testId("public-conversation-questions"));
    expect(body).not.toContain('data-testid="connect-viewer-composer-slot"');
  });

  it("opens with what the person wrote and anchors the Decision", () => {
    const body = renderBody(conversationFromPost);

    expect(count(body, ROW)).toBe(8);
    expect(body).toContain("We need to settle the pricing page before the November freeze.");
    expect(body).toContain('id="decision"');
    expect(body).toContain('href="#decision"');
  });

  it("server renders only the first window of a long conversation, under the earlier-count line", () => {
    const body = renderBody(longConversation);
    const omitted = m.public_links_viewer_omitted({ count: longConversation.payload.omitted });

    expect(body).toContain('data-viewer-layout="flow"');
    expect(count(body, ROW)).toBe(FIRST_WINDOW_ROWS);
    expect(body).toContain('id="chat-message_long_0"');
    expect(body).toContain(`id="chat-message_long_${FIRST_WINDOW_ROWS - 1}"`);
    expect(body).not.toContain(`id="chat-message_long_${FIRST_WINDOW_ROWS}"`);
    expect(body).not.toContain('id="chat-message_long_640"');
    expect(body.indexOf(omitted)).toBeGreaterThan(-1);
    expect(body.indexOf(omitted)).toBeLessThan(body.indexOf('data-viewer-list=""'));
  });

  it("leaves the message list out of a conversation with no messages", () => {
    const body = renderBody(emptyConversation);

    expect(headingOf(body)).toBe(emptyConversation.payload.card.title);
    expect(body).toContain(testId("public-conversation-status"));
    expect(body).not.toContain(testId("public-conversation-messages"));
    expect(count(body, ROW)).toBe(0);
  });

  it("leaves the status off a Discussing conversation that has not earned it", () => {
    const body = renderBody(conversationDiscussing);

    expect(body).not.toContain(testId("public-conversation-status"));
    expect(body).not.toContain(m.circle_chat_status_phase({ phase: "discussing" }));
    expect(body).toContain(testId("public-conversation-faces"));
    expect(body).toContain(m.common_counts_messages({ count: 2 }));
  });
});

describe("public chat outcome view on the server", () => {
  it("shows what was agreed, the open questions and the people, and no message", () => {
    const body = renderBody(outcome);

    expect(headingOf(body)).toBe(outcome.payload.card.title);
    expect(body).toContain('data-shape="outcome"');
    expect(body).toContain(testId("public-conversation-agreed"));
    expect(body).toContain("Ship the pricing page on Thursday with the new annual discount copy.");
    expect(body).toContain(testId("public-conversation-questions"));
    expect(body).toContain(testId("public-conversation-people"));
    expect(body).not.toContain(testId("public-conversation-messages"));
    expect(count(body, ROW)).toBe(0);
    expect(body).not.toContain("Legal signed off this morning.");
  });

  it("carries the Decision when there is one", () => {
    const body = renderBody(outcomeDecided);

    expect(body).toContain('id="decision"');
    expect(body).toContain("The pricing page ships on Thursday with the annual discount copy.");
  });

  it("says so when nothing was agreed or decided yet", () => {
    const body = renderBody(outcomeWaiting);

    expect(body).toContain(testId("public-conversation-no-outcome"));
    expect(body).toContain(m.public_links_viewer_no_outcome());
    expect(body).not.toContain(testId("public-conversation-agreed"));
  });
});

describe("public chat message view on the server", () => {
  it("renders one message and the conversation it sits in", () => {
    const body = renderBody(message);

    expect(headingOf(body)).toBe(
      m.public_links_viewer_message_title({ name: message.payload.message.author.name }),
    );
    expect(body).toContain(testId("public-message"));
    expect(count(body, ROW)).toBe(1);
    expect(body).toContain(testId("connect-viewer-chat-topic"));
    expect(body).toContain(message.payload.conversation.title);
    expect(body).not.toContain(testId("connect-viewer-chat-reply-line"));
  });

  it("names who it replied to, in full, without the message the link doesn't share", () => {
    const body = renderBody(messageReply);
    const line =
      /data-testid="connect-viewer-chat-reply-line"[\s\S]*?<\/div>/u.exec(body)?.[0] ?? "";

    expect(line).toContain('data-reply="offPage"');
    expect(line).toContain(m.connect_viewer_chat_reply_off_page_prefix());
    expect(line).toContain("Theo Park");
    expect(line).not.toContain("max-w-[45cqw]");
    expect(body).not.toContain('href="#chat-message_ship_day"');
    expect(body).not.toContain(testId("connect-viewer-chat-topic"));
  });

  it("shows a run Reintersect started as one card", () => {
    const body = renderBody(messageFromReintersect);

    expect(count(body, testId("connect-viewer-chat-card"))).toBe(1);
    expect(body).toContain("Update the pricing table");
  });

  it("renders a message that has no text", () => {
    const body = renderBody(messageWithoutText);

    expect(count(body, ROW)).toBe(1);
  });
});
