import { describe, expect, it } from "vitest";
import { callRecapLocation } from "#schema/externalReferences/reintersectCall";
import {
  agentConversationPath,
  appStreamsPath,
  callCardPath,
  callPath,
  callRecapPath,
  circlePath,
  conversationPath,
  getAgentConversationPermalink,
  getAppStreamPermalink,
  getCallPermalink,
  getCallRecapPermalink,
  getConversationPermalink,
  getMessagePermalink,
  getOpenInWorkspacePermalink,
  getPublicCallRecapPermalink,
  getPublicCallRsvpPermalink,
  getReplyPermalink,
  openInWorkspacePath,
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

describe("call permalinks", () => {
  it("builds the call room path and the absolute URL from the same template", () => {
    const options = { callId: "call-789", postId: "conversation-123", teamSlug: "product" };

    expect(callPath(options)).toBe("/circles/product/conversation/conversation-123/call/call-789");
    expect(getCallPermalink({ ...options, origin })).toBe(
      "https://app.reintersect.com/circles/product/conversation/conversation-123/call/call-789",
    );
  });
});

describe("call card paths", () => {
  it("opens the conversation with the call's card revealed", () => {
    expect(
      callCardPath({ callId: "call-789", postId: "conversation-123", teamSlug: "product" }),
    ).toBe("/circles/product/conversation/conversation-123?call=call-789");
  });
});

describe("open in workspace permalinks", () => {
  const recap = "/circles/product/conversation/conversation-123/call/call-789/summary?source=share";

  it("puts the workspace in front of the in-app path and keeps its query", () => {
    expect(openInWorkspacePath({ workspaceId: "org-1", path: recap })).toBe(`/open/org-1${recap}`);
    expect(getOpenInWorkspacePermalink({ origin, workspaceId: "org-1", path: recap })).toBe(
      `https://app.reintersect.com/open/org-1${recap}`,
    );
  });

  it("never lets the workspace escape its path segment", () => {
    expect(openInWorkspacePath({ workspaceId: "a/../b", path: "/people/p-1" })).toBe(
      "/open/a%2F..%2Fb/people/p-1",
    );
  });
});

describe("call recap permalinks", () => {
  const options = { callId: "call-789", postId: "conversation-123", teamSlug: "product" };

  it("opens the recap summary without a query when nothing is cited", () => {
    expect(callRecapPath(options)).toBe(
      "/circles/product/conversation/conversation-123/call/call-789/summary",
    );
  });

  it("carries the source and the cited segment", () => {
    expect(getCallRecapPermalink({ ...options, origin, segment: 14, source: "citation" })).toBe(
      "https://app.reintersect.com/circles/product/conversation/conversation-123/call/call-789/summary?source=citation&segment=14",
    );
  });

  it("keeps segment zero and drops an absent source", () => {
    expect(callRecapPath({ ...options, segment: 0, source: null })).toBe(
      "/circles/product/conversation/conversation-123/call/call-789/summary?segment=0",
    );
  });

  it("opens the transcript pane at a cited segment", () => {
    expect(
      callRecapPath({
        ...options,
        source: "citation",
        pane: "transcript",
        segment: 14,
        transcriptVersion: 3,
      }),
    ).toBe(
      "/circles/product/conversation/conversation-123/call/call-789/summary?source=citation&pane=transcript&segment=14&transcriptVersion=3",
    );
  });

  it("keeps transcript version zero", () => {
    expect(
      callRecapPath({ ...options, pane: "transcript", segment: 14, transcriptVersion: 0 }),
    ).toBe(
      "/circles/product/conversation/conversation-123/call/call-789/summary?pane=transcript&segment=14&transcriptVersion=0",
    );
  });

  it.each([0, 3])(
    "round-trips transcript version %s without an explicit pane",
    (transcriptVersion) => {
      const path = callRecapPath({ ...options, transcriptVersion });
      const permalink = getCallRecapPermalink({ ...options, origin, transcriptVersion });

      expect(new URL(path, origin).searchParams.get("pane")).toBe("transcript");
      expect(callRecapLocation(permalink)).toEqual({ ...options, origin, transcriptVersion });
    },
  );

  it("keeps a chat message as the destination when a transcript version is also supplied", () => {
    const permalink = getCallRecapPermalink({
      ...options,
      origin,
      message: "chat-42",
      transcriptVersion: 3,
    });
    const url = new URL(permalink);

    expect(url.searchParams.get("pane")).toBe("chat");
    expect(url.searchParams.get("message")).toBe("chat-42");
    expect(callRecapLocation(permalink)).toEqual({ ...options, origin });
  });

  it("opens the chat pane on a cited chat message", () => {
    expect(callRecapPath({ ...options, source: "search", message: "chat-42" })).toBe(
      "/circles/product/conversation/conversation-123/call/call-789/summary?source=search&pane=chat&message=chat-42",
    );
  });

  it("points at a summary item without switching panes", () => {
    expect(callRecapPath({ ...options, item: "item:1.2" })).toBe(
      "/circles/product/conversation/conversation-123/call/call-789/summary?item=item%3A1.2",
    );
    expect(callRecapPath({ ...options, source: "citation", item: null })).toBe(
      "/circles/product/conversation/conversation-123/call/call-789/summary?source=citation",
    );
  });
});

describe("public call recap permalinks", () => {
  it("puts the share token under /call on the share origin", () => {
    expect(
      getPublicCallRecapPermalink({
        origin: "https://shared.reintersect.com",
        token: "q3Vd8mP0bXz7Lk2Nw9TfYc4Rj6Hs1Ga5Ue0Oi8Ky2Ep",
      }),
    ).toBe("https://shared.reintersect.com/call/q3Vd8mP0bXz7Lk2Nw9TfYc4Rj6Hs1Ga5Ue0Oi8Ky2Ep");
  });

  it("keeps a stack origin's port and ignores its trailing slash", () => {
    expect(
      getPublicCallRecapPermalink({
        origin: "https://shared.video-calling.reintersect.local:1355/",
        token: "hx7k2m9p",
      }),
    ).toBe("https://shared.video-calling.reintersect.local:1355/call/hx7k2m9p");
  });

  it("never lets a token escape its path segment", () => {
    expect(
      getPublicCallRecapPermalink({ origin: "https://shared.reintersect.com", token: "a/../b?c" }),
    ).toBe("https://shared.reintersect.com/call/a%2F..%2Fb%3Fc");
  });
});

describe("public call RSVP permalinks", () => {
  it("puts the invite token under /rsvp on the share origin and keeps it in one segment", () => {
    expect(
      getPublicCallRsvpPermalink({ origin: "https://shared.reintersect.com", token: "In_v-1" }),
    ).toBe("https://shared.reintersect.com/rsvp/In_v-1");
    expect(
      getPublicCallRsvpPermalink({ origin: "https://shared.reintersect.com/", token: "a/../b?c" }),
    ).toBe("https://shared.reintersect.com/rsvp/a%2F..%2Fb%3Fc");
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
    [
      callPath({ callId: "call-1", postId: "post-1", teamSlug: "product" }),
      { kind: "call", callId: "call-1", postId: "post-1", teamSlug: "product" },
    ],
    [
      "/circles/product/conversation/post-1/call/call-1/",
      { kind: "call", callId: "call-1", postId: "post-1", teamSlug: "product" },
    ],
    [
      callRecapPath({ callId: "call-1", postId: "post-1", teamSlug: "product" }),
      { kind: "callRecap", callId: "call-1", postId: "post-1", teamSlug: "product" },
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
    "/circles/product/conversation/post-1/call",
    "/circles/product/conversation/post-1/call/call%2Fone",
    "/circles/product/conversation/post-1/call/call-1/transcript",
    "/circles/product/conversation/post-1/call/call-1/summary/extra",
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
