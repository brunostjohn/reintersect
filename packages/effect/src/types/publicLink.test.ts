import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { passportShareFixture } from "#testFixtures/passport";
import { PublicLinkMediaSchema, PublicLinkSchema } from "./publicLink";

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

const decode = Schema.decodeUnknownEither(PublicLinkSchema);

describe("PublicLinkSchema", () => {
  it.each([
    ["post", POST_PAYLOAD],
    ["decision", DECISION_PAYLOAD],
    ["agentChat", CHAT_PAYLOAD],
    ["passport", PASSPORT_PAYLOAD],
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
  ] as const)("rejects a %s link carrying another kind's payload", (kind, payload) => {
    expect(Either.isLeft(decode({ ...BASE, kind, payload }))).toBe(true);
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
});
