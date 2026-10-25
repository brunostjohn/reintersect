import type { ViewChatPage, ViewReplyPage } from "@reintersect/connect-svelte/types";
import {
  AARON_REPLY,
  ACTIVE_CIRCLE,
  CONVERSATION,
  MARA_REPLY,
  WORKSPACE_PEER_CIRCLE,
} from "@reintersect/connect-svelte/fixtures";
import { describe, expect, it } from "vitest";
import {
  viewerChatMeta,
  viewerConversationMeta,
  viewerGateMeta,
  viewerIndexMeta,
  viewerStateMeta,
} from "./meta";

const SHARE_ORIGIN = "https://shared.reintersect.com";

const VIEW = { connectionId: "cmconnect7k2m9x", key: "q3Vb8Zp1-xY_4mT0" };

const VIEW_URL = `${SHARE_ORIGIN}/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0`;

const PATH = { ...VIEW, postId: CONVERSATION.id };

const REPLIES: ViewReplyPage = {
  items: [MARA_REPLY, AARON_REPLY],
  previousCursor: null,
  nextCursor: null,
  anchorId: AARON_REPLY.id,
  resources: CONVERSATION.resources,
};

describe("viewerIndexMeta", () => {
  it("names the circle for a signed-in reader and never the key", () => {
    const meta = viewerIndexMeta({ circle: ACTIVE_CIRCLE, view: VIEW, shareOrigin: SHARE_ORIGIN });

    expect(meta.title).toBe("Rocicorp");
    expect(meta.description).toBe(ACTIVE_CIRCLE.circleDescription);
    expect(meta.robots).toBe("noindex, nofollow, noarchive");
    expect(meta.openGraph.url).toBe(VIEW_URL);
    expect(meta.openGraph.images).toEqual([
      {
        url: `${VIEW_URL}/og.png`,
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Shared by Acme on Reintersect",
      },
    ]);
    expect(meta.twitter).toMatchObject({
      cardType: "summary_large_image",
      image: `${VIEW_URL}/og.png`,
    });
    expect(`${meta.title} ${meta.description}`).not.toContain(VIEW.key);
  });

  it("says who shared a circle without a description", () => {
    const meta = viewerIndexMeta({
      circle: WORKSPACE_PEER_CIRCLE,
      view: VIEW,
      shareOrigin: SHARE_ORIGIN,
    });

    expect(meta.description).toBe("Shared by Acme with Northwind");
  });
});

describe("viewerChatMeta", () => {
  const CHAT: ViewChatPage = {
    items: [
      {
        kind: "message",
        id: "entry_1",
        createdAt: "2026-09-26T09:12:00.000Z",
        messageId: "message_1",
        viewerPath: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0?message=message_1#chat-message_1",
        author: MARA_REPLY.author,
        content: MARA_REPLY.content,
        gif: false,
        editedAt: null,
        replyTo: null,
        conversation: null,
        reactions: [],
        fileIds: [],
      },
    ],
    previousCursor: null,
    nextCursor: null,
    anchorId: "message_1",
    resources: CONVERSATION.resources,
  };
  const options = { circle: ACTIVE_CIRCLE, view: VIEW, shareOrigin: SHARE_ORIGIN, chat: [CHAT] };

  it("describes a chat circle like the circle when no message is linked", () => {
    expect(viewerChatMeta({ ...options, messageId: null })).toStrictEqual(
      viewerIndexMeta({ circle: ACTIVE_CIRCLE, view: VIEW, shareOrigin: SHARE_ORIGIN }),
    );
  });

  it("describes a linked message from its words and keeps it in the page address", () => {
    const meta = viewerChatMeta({ ...options, messageId: "message_1" });

    expect(meta.title).toBe("Rocicorp");
    expect(meta.description).toBe(
      "Thanks. We see the same stall on our replica when the sweep overlaps.",
    );
    expect(meta.canonical).toBe(`${VIEW_URL}?message=message_1`);
    expect(meta.openGraph.images[0]?.url).toBe(`${VIEW_URL}/og.png`);
  });

  it("falls back to the circle when the linked message isn't in the window", () => {
    const meta = viewerChatMeta({ ...options, messageId: "message_gone" });

    expect(meta.description).toBe(ACTIVE_CIRCLE.circleDescription);
    expect(meta.canonical).toBe(VIEW_URL);
  });
});

describe("viewerConversationMeta", () => {
  it("describes the conversation from its opening post", () => {
    const meta = viewerConversationMeta({
      circle: ACTIVE_CIRCLE,
      conversation: CONVERSATION,
      replies: [REPLIES],
      path: PATH,
      replyId: null,
      shareOrigin: SHARE_ORIGIN,
    });

    expect(meta.title).toBe(CONVERSATION.title);
    expect(meta.description).toMatch(/^Since Tuesday the cache stops answering/u);
    expect(meta.openGraph.url).toBe(`${VIEW_URL}/c/post_1`);
    expect(meta.openGraph.images[0]).toMatchObject({
      url: `${VIEW_URL}/c/post_1/og.png`,
      alt: "Shared by Acme on Reintersect",
    });
  });

  it("describes a reply permalink from that reply", () => {
    const meta = viewerConversationMeta({
      circle: ACTIVE_CIRCLE,
      conversation: CONVERSATION,
      replies: [REPLIES],
      path: PATH,
      replyId: AARON_REPLY.id,
      shareOrigin: SHARE_ORIGIN,
    });

    expect(meta.description).toBe("We'll ship the fix behind a flag in 0.25.1.");
    expect(meta.openGraph.url).toBe(`${VIEW_URL}/c/post_1?reply=reply_2`);
    expect(meta.openGraph.images[0]).toMatchObject({
      url: `${VIEW_URL}/c/post_1/og.png?reply=reply_2`,
      alt: "Shared by Acme on Reintersect",
    });
  });

  it("falls back to the conversation when the permalinked reply isn't shared", () => {
    const meta = viewerConversationMeta({
      circle: ACTIVE_CIRCLE,
      conversation: CONVERSATION,
      replies: [REPLIES],
      path: PATH,
      replyId: "reply_internal",
      shareOrigin: SHARE_ORIGIN,
    });

    expect(meta.openGraph.url).toBe(`${VIEW_URL}/c/post_1`);
    expect(meta.openGraph.images[0]?.url).toBe(`${VIEW_URL}/c/post_1/og.png`);
  });
});

describe("viewerGateMeta", () => {
  it("unfurls only the host and the sign-in line, never what the link shares", () => {
    const meta = viewerGateMeta({
      gate: {
        hostWorkspaceName: "Acme",
        hostWorkspaceLogoUrl: null,
        provider: "discord",
        state: "open",
      },
      pagePath: `/connect/${VIEW.connectionId}/${VIEW.key}/c/post_1`,
      imagePath: `/connect/${VIEW.connectionId}/${VIEW.key}/c/post_1/og.png`,
      shareOrigin: SHARE_ORIGIN,
    });

    expect(meta.title).toBe("Shared by Acme on Reintersect");
    expect(meta.description).toBe("Sign in with Discord to view");
    expect(meta.openGraph.images[0]).toMatchObject({
      url: `${VIEW_URL}/c/post_1/og.png`,
      alt: "Shared by Acme on Reintersect",
    });
  });
});

describe("viewerStateMeta", () => {
  it("points a dead link at its own image, which draws the state card", () => {
    const meta = viewerStateMeta({
      state: "linkInvalid",
      pagePath: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0",
      imagePath: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/og.png",
      shareOrigin: SHARE_ORIGIN,
    });

    expect(meta.title).toBe("This link doesn't work");
    expect(meta.openGraph.images[0]).toMatchObject({
      url: `${VIEW_URL}/og.png`,
      alt: "This link doesn't work",
    });
  });

  it("names a conversation the link doesn't share", () => {
    const meta = viewerStateMeta({
      state: "conversationMissing",
      pagePath: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/c/post_gone",
      imagePath: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/c/post_gone/og.png",
      shareOrigin: SHARE_ORIGIN,
    });

    expect(meta.title).toBe("This conversation isn't shared here");
    expect(meta.description).toBe("It may have been deleted.");
  });

  it("names a call summary the link doesn't share, with its own image", () => {
    const meta = viewerStateMeta({
      state: "callMissing",
      pagePath: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/c/post_1/call/call_gone",
      imagePath: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/c/post_1/call/call_gone/og.png",
      shareOrigin: SHARE_ORIGIN,
    });

    expect(meta.title).toBe("This meeting summary isn't shared here");
    expect(meta.description).toBe("It may not be ready yet, or it was deleted.");
    expect(meta.openGraph.images[0]).toMatchObject({
      url: `${VIEW_URL}/c/post_1/call/call_gone/og.png`,
      alt: "This meeting summary isn't shared here",
    });
  });
});
