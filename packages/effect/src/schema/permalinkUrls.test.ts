import { describe, expect, it } from "vitest";
import {
  agentConversationPath,
  appStreamsPath,
  circlePath,
  conversationPath,
  getAgentConversationPermalink,
  getAppStreamPermalink,
  getConversationPermalink,
  getMessagePermalink,
  getReplyPermalink,
  parsePermalinkPath,
  personPath,
  replyPath,
  videoMomentPath,
} from "./permalinkUrls";

const origin = "https://app.reintersect.com";

describe("circle paths", () => {
  it("builds the in-app circle path", () => {
    expect(circlePath({ teamSlug: "product" })).toBe("/circles/product");
  });
});

describe("conversation permalinks", () => {
  it("builds the in-app path and the absolute URL from the same template", () => {
    const options = { postId: "conversation-123", teamSlug: "product" };

    expect(conversationPath(options)).toBe("/circles/product/conversation/conversation-123");
    expect(getConversationPermalink({ ...options, origin })).toBe(
      "https://app.reintersect.com/circles/product/conversation/conversation-123",
    );
  });
});

describe("reply permalinks", () => {
  it("appends the parent-reply hash", () => {
    const options = { postId: "conversation-123", replyId: "reply-456", teamSlug: "product" };

    expect(replyPath(options)).toBe(
      "/circles/product/conversation/conversation-123#reply-reply-456",
    );
    expect(getReplyPermalink({ ...options, origin })).toBe(
      "https://app.reintersect.com/circles/product/conversation/conversation-123#reply-reply-456",
    );
  });

  it("appends the subreply hash when a parent reply is given", () => {
    const options = {
      parentReplyId: "reply-456",
      postId: "conversation-123",
      replyId: "subreply-789",
      teamSlug: "product",
    };

    expect(replyPath(options)).toBe(
      "/circles/product/conversation/conversation-123#reply-reply-456-subreply-subreply-789",
    );
    expect(getReplyPermalink({ ...options, origin })).toBe(
      "https://app.reintersect.com/circles/product/conversation/conversation-123#reply-reply-456-subreply-subreply-789",
    );
  });

  it("treats a missing parent reply as a top-level reply", () => {
    const options = { postId: "conversation-123", replyId: "reply-456", teamSlug: "product" };

    expect(replyPath({ ...options, parentReplyId: null })).toBe(replyPath(options));
  });
});

describe("video moment paths", () => {
  const options = {
    fileUploadId: "upload-1",
    postId: "conversation-123",
    teamSlug: "product",
    timeMs: 83_400,
  };

  it("adds the video moment search to the conversation path", () => {
    expect(videoMomentPath(options)).toBe(
      "/circles/product/conversation/conversation-123?video=upload-1&t=83",
    );
  });

  it("appends the reply hash after the search", () => {
    expect(videoMomentPath({ ...options, replyId: "reply-456" })).toBe(
      "/circles/product/conversation/conversation-123?video=upload-1&t=83#reply-reply-456",
    );
  });

  it("appends the subreply hash when a parent reply is given", () => {
    expect(
      videoMomentPath({ ...options, parentReplyId: "reply-456", replyId: "subreply-789" }),
    ).toBe(
      "/circles/product/conversation/conversation-123?video=upload-1&t=83#reply-reply-456-subreply-subreply-789",
    );
  });
});

describe("message permalinks", () => {
  it("builds the person URL with the message hash", () => {
    expect(getMessagePermalink({ origin, personId: "person-1", messageId: "message-9" })).toBe(
      "https://app.reintersect.com/people/person-1#message-message-9",
    );
  });
});

describe("agent conversation permalinks", () => {
  it("builds the in-app path and the absolute URL from the same template", () => {
    const conversationId = "conversation-1";

    expect(agentConversationPath({ conversationId })).toBe("/agents/conversation-1");
    expect(getAgentConversationPermalink({ origin, conversationId })).toBe(
      "https://app.reintersect.com/agents/conversation-1",
    );
  });
});

describe("permalink path parsing", () => {
  it.each([
    [personPath({ personId: "person-1" }), { kind: "person", personId: "person-1" }],
    [circlePath({ teamSlug: "product" }), { kind: "circle", teamSlug: "product" }],
    [
      conversationPath({ postId: "post-1", teamSlug: "product" }),
      { kind: "conversation", postId: "post-1", teamSlug: "product" },
    ],
    [
      agentConversationPath({ conversationId: "agent-1" }),
      { kind: "agentConversation", conversationId: "agent-1" },
    ],
  ])("parses %s", (pathname, expected) => {
    expect(parsePermalinkPath(pathname)).toEqual(expected);
  });

  it.each([
    "/",
    "/people",
    "/people/person%2Fone",
    "/circles/product/conversation",
    "/circles/product/decisions/decision-1",
    "/agents/agent-1/messages/message-1",
  ])("rejects unsupported path %s", (pathname) => {
    expect(parsePermalinkPath(pathname)).toBeUndefined();
  });
});

describe("app stream paths", () => {
  it("builds the circle apps path without a stream", () => {
    expect(appStreamsPath({ teamSlug: "product" })).toBe("/circles/product/app-streams");
  });

  it("selects a stream through the query string", () => {
    expect(appStreamsPath({ streamId: "stream 1", teamSlug: "product" })).toBe(
      "/circles/product/app-streams?stream=stream%201",
    );
  });

  it("builds the absolute stream permalink", () => {
    expect(getAppStreamPermalink({ appStreamId: "stream-123", origin, teamSlug: "product" })).toBe(
      "https://app.reintersect.com/circles/product/app-streams?stream=stream-123",
    );
  });
});
