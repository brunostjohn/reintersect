import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { passportShareFixture } from "#testFixtures/passport";
import { PublicLinkMediaSchema, PublicLinkSchema, PublicStoryQuoteAttrsSchema } from "./publicLink";

const AT = "2026-10-07T09:00:00.000Z";

const AUTHOR = {
  id: "member_dana",
  name: "Dana",
  avatarUrl: null,
  kind: "member",
  workspaceName: null,
  peerKind: null,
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
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
};

const BASE = {
  link: { title: "Pricing", snapshotAt: AT, includeReplies: true },
  workspace: { name: "Acme", logoUrl: null, seed: "org_1" },
  circle: { name: "Product", emoji: null },
  sharer: AUTHOR,
};

const POST_PAYLOAD = {
  conversation: {
    id: "post_1",
    title: "Pricing",
    author: AUTHOR,
    createdAt: AT,
    editedAt: null,
    lastActivityAt: AT,
    replyCount: 0,
    decision: null,
    reactions: [],
    fromChat: false,
    content: { type: "doc", content: [] },
    fileIds: [],
    callIds: [],
    participants: [AUTHOR],
    resources: RESOURCES,
  },
  replies: null,
};

const DECISION_PAYLOAD = {
  decision: { id: "decision_1", title: "Ship it", summary: "", resolvedAt: AT, url: "" },
  post: { title: "Pricing", author: AUTHOR },
  resources: RESOURCES,
};

const CHAT_PAYLOAD = {
  agent: { name: "Claude Code", seed: "conversation_1", harness: "claudeCode" },
  owner: AUTHOR,
  turns: [
    {
      _tag: "user",
      id: "event_1",
      createdAt: AT,
      author: AUTHOR,
      content: { type: "doc", content: [] },
      fileIds: ["file_1"],
    },
    {
      _tag: "assistant",
      id: "event_2",
      createdAt: AT,
      parts: [
        { _tag: "step", title: "Ran a command", icon: "terminal", count: 2 },
        { _tag: "text", markdown: "Done." },
      ],
    },
  ],
  resources: RESOURCES,
};

const PASSPORT_PAYLOAD = {
  passport: passportShareFixture({ bearerMemberId: "member_dana", memberId: "member_eli" }),
  showPeople: false,
};

const MESSAGE = {
  id: "message_1",
  author: AUTHOR,
  createdAt: AT,
  editedAt: null,
  content: { type: "doc", content: [] },
  fileIds: ["file_1"],
  gif: false,
  replyTo: {
    _tag: "message",
    messageId: "message_0",
    author: AUTHOR,
    snippet: "Thursday?",
    attachmentCount: 0,
    onPage: false,
  },
  reactions: [{ emoji: "👍", count: 1, names: ["Dana"] }],
  cards: [{ kind: "run", title: "Update pricing", state: "succeeded" }],
};

const STORED_CARD = {
  id: "post_1",
  title: "Pricing",
  whereStands: "Copy lands Wednesday.",
  status: { phase: "agreed", label: null, icon: null, waitingOn: [] },
  agreed: { statement: "Ship on Thursday.", at: AT, by: [AUTHOR] },
  decision: null,
  openQuestions: [{ messageId: "message_1", askedBy: AUTHOR, text: "Who tells support?" }],
  people: [AUTHOR],
  startedBy: AUTHOR,
  startedAt: AT,
  lastMessageAt: AT,
  messageCount: 2,
};

const CARD = {
  ...STORED_CARD,
  status: { ...STORED_CARD.status, engaged: true },
  lineShown: true,
};

const MESSAGE_PAYLOAD = {
  message: MESSAGE,
  conversation: { title: "Pricing" },
  resources: RESOURCES,
};

const WHOLE_PAYLOAD = {
  shape: "whole",
  card: CARD,
  opening: null,
  items: [
    { _tag: "message", ...MESSAGE },
    {
      _tag: "call",
      id: "call_1",
      at: AT,
      title: null,
      startedAt: null,
      durationSeconds: null,
      participantCount: 0,
    },
    { _tag: "callTopic", id: "event_1", at: AT, callTitle: "Pricing sync" },
    { _tag: "run", id: "event_2", at: AT, title: null, state: "running", startedBy: null },
    { _tag: "decision", id: "event_3", at: AT, decisionId: "decision_1", title: "Ship it" },
    { _tag: "agreed", id: "agreed:post_1", at: AT, statement: "Ship on Thursday." },
  ],
  omitted: 0,
  resources: RESOURCES,
};

const OUTCOME_PAYLOAD = { shape: "outcome", card: CARD, resources: RESOURCES };

const STORY_PAYLOAD = {
  masthead: {
    emoji: "📱",
    title: "Mobile app",
    phase: "doing",
    whereStands: "The beta ships on Thursday.",
    people: [AUTHOR],
  },
  blocks: [
    {
      _tag: "prose",
      id: "block_1",
      region: "now",
      machine: true,
      content: { type: "doc", content: [] },
    },
    {
      _tag: "messageRun",
      id: "block_2",
      region: "body",
      circle: { name: "Product", emoji: null },
      messages: [
        {
          id: "message_1",
          author: AUTHOR,
          createdAt: AT,
          content: { type: "doc", content: [] },
          fileIds: ["file_1"],
        },
      ],
    },
    {
      _tag: "agentRun",
      id: "block_5",
      region: "body",
      title: "Research",
      agent: { name: "Reintersect", seed: "conversation_1", harness: null },
      turns: CHAT_PAYLOAD.turns,
    },
    {
      _tag: "conversations",
      id: "block_3",
      region: "live",
      items: [
        {
          id: "post_1",
          title: "Pricing",
          phase: "agreed",
          whereStands: null,
          circle: { name: "Product", emoji: "🚀" },
        },
      ],
    },
    {
      _tag: "decisions",
      id: "block_4",
      region: "live",
      items: [{ id: "decision_1", title: "Ship it", summary: null, decidedAt: AT, circle: null }],
    },
  ],
  resources: RESOURCES,
};

const decode = Schema.decodeUnknownEither(PublicLinkSchema);

describe("PublicLinkSchema", () => {
  it.each([
    ["post", POST_PAYLOAD],
    ["decision", DECISION_PAYLOAD],
    ["agentChat", CHAT_PAYLOAD],
    ["passport", PASSPORT_PAYLOAD],
    ["chatMessage", MESSAGE_PAYLOAD],
    ["chatConversation", WHOLE_PAYLOAD],
    ["chatConversation", OUTCOME_PAYLOAD],
    ["story", STORY_PAYLOAD],
  ] as const)("round trips a minimal %s link", (kind, payload) => {
    const wire = { ...BASE, kind, payload };
    const link = Either.getOrThrow(decode(wire));

    expect(link.kind).toBe(kind);
    expect(Schema.encodeSync(PublicLinkSchema)(link)).toStrictEqual(wire);
  });

  it("decodes chat turns and parts by tag", () => {
    const link = Either.getOrThrow(
      decode({ ...BASE, circle: null, kind: "agentChat", payload: CHAT_PAYLOAD }),
    );

    expect(link.kind === "agentChat" && link.payload.turns.map((turn) => turn._tag)).toStrictEqual([
      "user",
      "assistant",
    ]);
  });

  it.each([
    ["post", CHAT_PAYLOAD],
    ["agentChat", POST_PAYLOAD],
    ["decision", POST_PAYLOAD],
    ["passport", CHAT_PAYLOAD],
    ["post", PASSPORT_PAYLOAD],
    ["chatMessage", WHOLE_PAYLOAD],
    ["chatConversation", MESSAGE_PAYLOAD],
    ["post", OUTCOME_PAYLOAD],
    ["story", POST_PAYLOAD],
    ["post", STORY_PAYLOAD],
  ] as const)("rejects a %s link carrying another kind's payload", (kind, payload) => {
    expect(Either.isLeft(decode({ ...BASE, kind, payload }))).toBe(true);
  });

  it("reads a conversation's shape from its payload and its items by tag", () => {
    const whole = Either.getOrThrow(
      decode({ ...BASE, kind: "chatConversation", payload: WHOLE_PAYLOAD }),
    );
    const outcome = Either.getOrThrow(
      decode({ ...BASE, kind: "chatConversation", payload: OUTCOME_PAYLOAD }),
    );

    expect(
      whole.kind === "chatConversation" &&
        whole.payload.shape === "whole" &&
        whole.payload.items.map((item) => item._tag),
    ).toStrictEqual(["message", "call", "callTopic", "run", "decision", "agreed"]);
    expect(outcome.kind === "chatConversation" && outcome.payload.shape).toBe("outcome");
  });

  it("shows the line of a snapshot written before a line could be hidden", () => {
    const stored = Either.getOrThrow(
      decode({
        ...BASE,
        kind: "chatConversation",
        payload: { ...OUTCOME_PAYLOAD, card: STORED_CARD },
      }),
    );
    const hidden = Either.getOrThrow(
      decode({
        ...BASE,
        kind: "chatConversation",
        payload: { ...OUTCOME_PAYLOAD, card: { ...CARD, lineShown: false } },
      }),
    );

    expect(stored.kind === "chatConversation" && stored.payload.card.lineShown).toBe(true);
    expect(hidden.kind === "chatConversation" && hidden.payload.card.lineShown).toBe(false);
  });

  it("rejects an outcome that carries messages and a card with an unknown phase", () => {
    expect(
      Either.isLeft(
        decode({
          ...BASE,
          kind: "chatConversation",
          payload: {
            ...OUTCOME_PAYLOAD,
            card: { ...CARD, status: { ...CARD.status, phase: "shipping" } },
          },
        }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decode({
          ...BASE,
          kind: "chatConversation",
          payload: { ...WHOLE_PAYLOAD, items: [{ _tag: "message", id: "message_1" }] },
        }),
      ),
    ).toBe(true);
  });

  it("reads story quote attrs and keeps call quotes free of anything but who said what", () => {
    const decodeQuote = Schema.decodeUnknownEither(PublicStoryQuoteAttrsSchema);

    expect(
      Either.isRight(
        decodeQuote({
          kind: "call",
          author: null,
          place: { name: "Product", emoji: null },
          at: AT,
        }),
      ),
    ).toBe(true);
    expect(Either.isLeft(decodeQuote({ kind: "clip", author: null, place: null, at: null }))).toBe(
      true,
    );
  });

  it("rejects a story block with an unknown region or a story in an unknown phase", () => {
    const [prose] = STORY_PAYLOAD.blocks;

    expect(
      Either.isLeft(
        decode({
          ...BASE,
          kind: "story",
          payload: { ...STORY_PAYLOAD, blocks: [{ ...prose, region: "title" }] },
        }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decode({
          ...BASE,
          kind: "story",
          payload: {
            ...STORY_PAYLOAD,
            masthead: { ...STORY_PAYLOAD.masthead, phase: "agreed" },
          },
        }),
      ),
    ).toBe(true);
  });

  it("rejects a step part without a positive count", () => {
    const [user, assistant] = CHAT_PAYLOAD.turns;
    const payload = {
      ...CHAT_PAYLOAD,
      turns: [user, { ...assistant, parts: [{ _tag: "step", title: "x", icon: "bot", count: 0 }] }],
    };

    expect(Either.isLeft(decode({ ...BASE, kind: "agentChat", payload }))).toBe(true);
  });
});

describe("PublicLinkMediaSchema", () => {
  it("keeps name and size optional", () => {
    const media = { fileId: "file_1", kind: "videoPoster" };

    expect(Schema.decodeUnknownSync(PublicLinkMediaSchema)(media)).toStrictEqual(media);
    expect(() =>
      Schema.decodeUnknownSync(PublicLinkMediaSchema)({ ...media, kind: "video" }),
    ).toThrow();
  });

  it("carries the message a chat file belongs to", () => {
    const media = { fileId: "file_1", kind: "image", messageId: "message_1" };

    expect(Schema.decodeUnknownSync(PublicLinkMediaSchema)(media)).toStrictEqual(media);
  });
});
