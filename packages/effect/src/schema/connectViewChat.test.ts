import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  ConnectViewCircleSchema,
  ConnectViewConversationPageSchema,
  ConnectViewConversationSchema,
} from "./connectView";
import { ConnectViewChatPageSchema, ConnectViewChatRowSchema } from "./connectViewChat";
import { connectConversationsPath, connectMessagePath, connectMessageUrl } from "./permalinkUrls";

const AUTHOR = {
  id: "actor_mara",
  name: "Mara Quinn",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Acme",
  peerKind: null,
};

const CONVERSATION = {
  id: "post_pricing",
  title: "Pricing page",
  viewerPath: "/connect/conn_1/key_1/c/post_pricing",
};

const RESOURCES = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  screenStudio: {},
  calls: {},
};

const MESSAGE = {
  kind: "message",
  id: "01JABCDEFGHJKMNPQRSTVWXYZ0",
  createdAt: "2026-10-12T09:30:00.000Z",
  messageId: "message_1",
  viewerPath: "/connect/conn_1/key_1?message=message_1#chat-message_1",
  author: AUTHOR,
  content: { type: "doc", content: [] },
  gif: false,
  editedAt: null,
  replyTo: {
    kind: "message",
    messageId: "message_0",
    viewerPath: "/connect/conn_1/key_1?message=message_0#chat-message_0",
    author: AUTHOR,
    snippet: "Can we ship Thursday?",
    attachmentCount: 0,
  },
  conversation: CONVERSATION,
  reactions: [{ emoji: "👍", count: 2, names: ["Mara Quinn", "Aaron Boodman · Rocicorp"] }],
  fileIds: ["file_1"],
};

const ANCHOR = {
  kind: "conversation",
  id: "01JABCDEFGHJKMNPQRSTVWXYZ1",
  createdAt: "2026-10-10T09:30:00.000Z",
  conversation: CONVERSATION,
  author: AUTHOR,
  excerpt: "We need a pricing page before launch.",
  replyCount: 4,
  lastActivityAt: "2026-10-11T12:00:00.000Z",
};

const CALL = {
  kind: "call",
  id: "01JABCDEFGHJKMNPQRSTVWXYZ2",
  createdAt: "2026-10-12T10:00:00.000Z",
  callId: "call_1",
  conversation: null,
};

const CIRCLE = {
  connectionId: "conn_1",
  circleName: "Launch",
  circleEmoji: "🚀",
  circleDescription: null,
  bannerUrl: null,
  bannerSeed: "launch",
  hostOrganizationId: "org_1",
  hostWorkspaceName: "Acme",
  hostWorkspaceLogoUrl: null,
  peers: [],
  memberCount: 3,
  members: [],
  recentAuthors: [],
  status: "active",
  endedAt: null,
  conversationCount: 2,
  decisionCount: 0,
};

const SUMMARY = {
  id: "post_pricing",
  title: "Pricing page",
  author: AUTHOR,
  createdAt: "2026-10-10T09:30:00.000Z",
  editedAt: null,
  lastActivityAt: "2026-10-11T12:00:00.000Z",
  replyCount: 4,
  decision: null,
  reactions: [],
  participants: [],
};

const HEADER = {
  ...SUMMARY,
  content: { type: "doc", content: [] },
  fileIds: [],
  callIds: [],
  resources: RESOURCES,
};

describe("ConnectViewChatPageSchema", () => {
  it("decodes a page that mixes a message, an older conversation and a call", () => {
    const decode = Schema.decodeUnknownEither(ConnectViewChatPageSchema);
    const page = Either.getOrThrow(
      decode({
        items: [ANCHOR, MESSAGE, CALL],
        previousCursor: ANCHOR.id,
        nextCursor: null,
        anchorId: MESSAGE.messageId,
        resources: RESOURCES,
      }),
    );

    expect(page.items.map(({ kind }) => kind)).toEqual(["conversation", "message", "call"]);
    expect(page.anchorId).toBe("message_1");
    expect(page.resources.chat).toEqual({});
  });

  it("encodes a decoded page back to the wire shape it read", () => {
    const wire = {
      items: [MESSAGE],
      previousCursor: null,
      nextCursor: null,
      anchorId: null,
      resources: { ...RESOURCES, chat: {}, integrationBlocks: {} },
    };
    const page = Schema.decodeUnknownSync(ConnectViewChatPageSchema)(wire);

    expect(Schema.encodeSync(ConnectViewChatPageSchema)(page)).toStrictEqual(wire);
  });

  it("accepts a reply whose original is not shared through the link", () => {
    const decode = Schema.decodeUnknownEither(ConnectViewChatRowSchema);

    expect(
      Either.isRight(decode({ ...MESSAGE, replyTo: { kind: "unavailable" }, conversation: null })),
    ).toBe(true);
  });

  it("refuses a row of a kind the viewer does not know and a message without its permalink", () => {
    const decode = Schema.decodeUnknownEither(ConnectViewChatRowSchema);
    const { viewerPath: _, ...withoutPermalink } = MESSAGE;

    expect(Either.isLeft(decode({ ...MESSAGE, kind: "system" }))).toBe(true);
    expect(Either.isLeft(decode(withoutPermalink))).toBe(true);
  });
});

describe("the additive circle and conversation fields", () => {
  it("reads a circle from a backend that predates chat as a conversations circle", () => {
    const circle = Schema.decodeUnknownSync(ConnectViewCircleSchema)(CIRCLE);

    expect(circle.surface).toBe("conversations");
    expect(
      Schema.decodeUnknownSync(ConnectViewCircleSchema)({ ...CIRCLE, surface: "chat" }),
    ).toMatchObject({ surface: "chat" });
  });

  it("reads a conversation without the chat mark as one written as a conversation", () => {
    const decode = Schema.decodeUnknownSync(ConnectViewConversationSchema);

    expect(decode(HEADER).fromChat).toBe(false);
    expect(decode({ ...HEADER, fromChat: true }).fromChat).toBe(true);
  });
});

describe("the conversation list", () => {
  it("carries the chat mark on a summary and defaults it for an older backend", () => {
    const decode = Schema.decodeUnknownSync(ConnectViewConversationPageSchema);
    const page = (mark: object) => ({
      items: [{ ...SUMMARY, preview: { type: "doc", content: [] }, ...mark }],
      olderCursor: null,
      newerCursor: null,
      anchorId: null,
      resources: RESOURCES,
    });

    expect(decode(page({})).items[0]?.fromChat).toBe(false);
    expect(decode(page({ fromChat: true })).items[0]?.fromChat).toBe(true);
  });
});

describe("Connect message links", () => {
  const view = { connectionId: "conn 1", key: "key_1" };

  it("names the message in the query for the server and in the fragment for the browser", () => {
    expect(connectMessagePath({ ...view, messageId: "message_1" })).toBe(
      "/connect/conn%201/key_1?message=message_1#chat-message_1",
    );
  });

  it("keeps the search a caller adds, such as a video moment", () => {
    expect(
      connectMessagePath({ ...view, messageId: "message_1", search: "?video=file_1&t=1200" }),
    ).toBe("/connect/conn%201/key_1?video=file_1&t=1200&message=message_1#chat-message_1");
  });

  it("builds the absolute link on the share origin", () => {
    expect(
      connectMessageUrl({
        ...view,
        shareUrl: "https://shared.reintersect.test",
        messageId: "message_1",
      }),
    ).toBe(
      "https://shared.reintersect.test/connect/conn%201/key_1?message=message_1#chat-message_1",
    );
  });

  it("puts the conversation list under the circle", () => {
    expect(connectConversationsPath(view)).toBe("/connect/conn%201/key_1/conversations");
  });
});
