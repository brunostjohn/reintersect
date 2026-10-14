import { ACTIVE_CIRCLE } from "@reintersect/connect-svelte/fixtures";
import { describe, expect, it } from "vitest";
import { viewerLinkedChatTabs, viewerPageSurface, viewerSurface, viewerTabs } from "./surface";

const VIEW = { connectionId: "cmconnect7k2m9x", key: "q3Vb8Zp1-xY_4mT0" };

describe("viewerSurface", () => {
  it("shows the chat only for a circle the backend says is a chat", () => {
    expect(viewerSurface({ ...ACTIVE_CIRCLE, surface: "chat" })).toBe("chat");
    expect(viewerSurface({ ...ACTIVE_CIRCLE, surface: "conversations" })).toBe("conversations");
  });

  it("keeps the conversation list for an older backend and for a circle that did not load", () => {
    expect(viewerSurface(ACTIVE_CIRCLE)).toBe("conversations");
    expect(viewerSurface(undefined)).toBe("conversations");
  });
});

describe("viewerPageSurface", () => {
  const chat = { ...ACTIVE_CIRCLE, surface: "chat" } as const;

  it("follows the circle when the link names no message", () => {
    expect(viewerPageSurface({ circle: chat, messageId: null })).toBe("chat");
    expect(viewerPageSurface({ circle: ACTIVE_CIRCLE, messageId: null })).toBe("conversations");
  });

  it("shows the chat for a linked message even after the circle stopped being a chat", () => {
    expect(viewerPageSurface({ circle: ACTIVE_CIRCLE, messageId: "message_1" })).toBe("chat");
  });

  it("keeps the conversation list, and its sign-in gate, while the circle is unread", () => {
    expect(viewerPageSurface({ circle: undefined, messageId: "message_1" })).toBe("conversations");
  });
});

describe("viewerTabs", () => {
  it("links the chat at the circle's own address and the conversations under it", () => {
    expect(viewerTabs({ view: VIEW, current: "conversations" })).toStrictEqual({
      current: "conversations",
      chatHref: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0",
      conversationsHref: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/conversations",
    });
  });
});

describe("viewerLinkedChatTabs", () => {
  it("keeps the linked message under Chat and sends Conversations to the circle's own list", () => {
    expect(viewerLinkedChatTabs({ view: VIEW, messageId: "message_1" })).toStrictEqual({
      current: "chat",
      chatHref: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0?message=message_1",
      conversationsHref: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0",
    });
  });
});
