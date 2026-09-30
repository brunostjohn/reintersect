import { CUSTOM_EMOJI_CAPTION_MAX_LENGTH } from "@reintersect/effect/schema/customEmoji";
import { Either, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { MemoryExtractionSourceSchema, MemoryMessageIdentitySchema } from "./schemas";

const fixture = {
  mode: { personalExtraction: true, sourceKind: "agent_chat" },
  currentDate: "2026-09-14",
  workspace: { name: "Reintersect", profile: null },
  people: [{ handle: "m1", name: "Bruno", isOwner: true }],
  peopleProfiles: [{ handle: "m1", profile: "Bruno runs the agent work." }],
  members: [{ handle: "m2", name: "Fabia Moreno" }],
  circles: [{ handle: "c1", name: "Design", isPrimary: true, profile: null }],
  repositories: [
    {
      handle: "r1",
      label: "reintersect/reintersect",
      defaultBranch: "dev",
      origin: "sandbox",
      profile: null,
    },
  ],
  existingMemories: [
    {
      handle: "e1",
      text: "Bruno keeps pull requests under 750 lines of source.",
      kind: "preference",
      scope: { kind: "member", memberHandle: "m1" },
      status: "current",
      recordedOn: "2026-09-01T10:00:00.000Z",
    },
  ],
  priorMessages: [
    { handle: "p1", from: "m1", role: "person", observedOn: "2026-09-10", text: "Earlier." },
  ],
  newMessages: [
    {
      handle: "s1",
      from: "m1",
      role: "person",
      observedOn: "2026-09-12",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "The rewrite ships this week.",
      servingRequestOf: null,
    },
  ],
  identities: {
    organizationId: "org_1",
    members: [{ handle: "m1", memberId: "member_1" }],
    circleIds: [{ handle: "c1", teamId: "team_1" }],
    repositoryIds: [{ handle: "r1", repositoryId: "904812" }],
    memoryIds: [{ handle: "e1", memoryId: "memory_1" }],
    messageIds: [
      {
        handle: "s1",
        kind: "agentConversation",
        conversationId: "conversation_1",
        messageId: "message_1",
        eventId: null,
        authorMemberId: "member_1",
      },
    ],
  },
};

const decode = Schema.decodeUnknownEither(MemoryExtractionSourceSchema);

describe("MemoryExtractionSourceSchema", () => {
  it("accepts an external guest in people", () => {
    const decoded = decode({
      ...fixture,
      people: [...fixture.people, { handle: "g1", name: "Ana", isOwner: false, external: true }],
    });

    expect(Either.isRight(decoded)).toBe(true);
  });

  it("decodes a fixture-shaped source", () => {
    const decoded = Schema.decodeUnknownSync(MemoryExtractionSourceSchema)(fixture);

    expect(decoded.mode).toStrictEqual({ personalExtraction: true, sourceKind: "agent_chat" });
    expect(decoded.existingMemories[0]?.scope).toStrictEqual({
      kind: "member",
      memberHandle: "m1",
    });
    expect(decoded.identities.messageIds[0]).toMatchObject({ kind: "agentConversation" });
  });

  it("carries the workspace directory beside the people who wrote here", () => {
    const decoded = Schema.decodeUnknownSync(MemoryExtractionSourceSchema)(fixture);

    expect(decoded.people.map(({ handle }) => handle)).toStrictEqual(["m1"]);
    expect(decoded.members).toStrictEqual([{ handle: "m2", name: "Fabia Moreno" }]);
  });

  it("carries nothing but a handle and a name for a workspace member", () => {
    const decoded = Schema.decodeUnknownSync(MemoryExtractionSourceSchema)({
      ...fixture,
      members: [{ handle: "m2", name: "Fabia Moreno", email: "fabia@example.com" }],
    });

    expect(decoded.members).toStrictEqual([{ handle: "m2", name: "Fabia Moreno" }]);
  });

  it("carries reactions on a new message and the custom emoji legend on the workspace", () => {
    const decoded = Schema.decodeUnknownSync(MemoryExtractionSourceSchema)({
      ...fixture,
      workspace: {
        ...fixture.workspace,
        customEmoji: [{ name: ":ship_it:", meaning: "approved, ready to ship" }],
      },
      newMessages: [
        { ...fixture.newMessages[0], reactions: [{ emoji: ":ship_it:", count: 3, by: ["m1"] }] },
      ],
    });

    expect(decoded.workspace.customEmoji).toStrictEqual([
      { name: ":ship_it:", meaning: "approved, ready to ship" },
    ]);
    expect(decoded.newMessages[0]?.reactions).toStrictEqual([
      { emoji: ":ship_it:", count: 3, by: ["m1"] },
    ]);
  });

  it("accepts a custom emoji meaning at the caption length", () => {
    const meaning = "a".repeat(CUSTOM_EMOJI_CAPTION_MAX_LENGTH);
    const workspace = { ...fixture.workspace, customEmoji: [{ name: ":ship_it:", meaning }] };

    expect(Either.isRight(decode({ ...fixture, workspace }))).toBe(true);
  });

  it("leaves reactions and the custom emoji legend out when a source has none", () => {
    const decoded = Schema.decodeUnknownSync(MemoryExtractionSourceSchema)(fixture);

    expect(decoded.workspace).not.toHaveProperty("customEmoji");
    expect(decoded.newMessages[0]).not.toHaveProperty("reactions");
  });

  it("carries a circle's pinned bookmarks", () => {
    const bookmarks = [
      { name: "Roadmap", href: "https://linear.app/reintersect/roadmap", folder: null },
      { name: "Growth", href: "https://posthog.com/dashboard/growth", folder: "Dashboards" },
    ];
    const decoded = Schema.decodeUnknownSync(MemoryExtractionSourceSchema)({
      ...fixture,
      circles: [{ ...fixture.circles[0], bookmarks }],
    });

    expect(decoded.circles[0]?.bookmarks).toStrictEqual(bookmarks);
  });

  it("leaves bookmarks out when a circle has none", () => {
    const decoded = Schema.decodeUnknownSync(MemoryExtractionSourceSchema)(fixture);

    expect(decoded.circles[0]).not.toHaveProperty("bookmarks");
  });

  it.each([
    { name: "a calendar date", value: "2026-09-14" },
    { name: "an instant", value: "2026-09-14T09:30:00.000Z" },
  ])("accepts $name as an observation time", ({ value }) => {
    const decoded = decode({
      ...fixture,
      newMessages: [{ ...fixture.newMessages[0], observedOn: value }],
    });

    expect(Either.isRight(decoded)).toBe(true);
  });

  it.each([
    { name: "a loose current date", patch: { currentDate: "14 September 2026" } },
    {
      name: "an unknown source kind",
      patch: { mode: { personalExtraction: true, sourceKind: "email" } },
    },
    {
      name: "an unknown memory status",
      patch: { existingMemories: [{ ...fixture.existingMemories[0], status: "archived" }] },
    },
    {
      name: "an unknown message role",
      patch: { newMessages: [{ ...fixture.newMessages[0], role: "bot" }] },
    },
    { name: "an optional field left out", patch: { newMessages: [{ handle: "s1", text: "hi" }] } },
    { name: "a workspace member with no name", patch: { members: [{ handle: "m2" }] } },
    { name: "the workspace directory left out", patch: { members: undefined } },
    {
      name: "a reaction nobody made",
      patch: {
        newMessages: [
          { ...fixture.newMessages[0], reactions: [{ emoji: "👍", count: 0, by: [] }] },
        ],
      },
    },
    {
      name: "a custom emoji name without its colons",
      patch: {
        workspace: { ...fixture.workspace, customEmoji: [{ name: "ship_it", meaning: null }] },
      },
    },
    {
      name: "a custom emoji meaning past the caption length",
      patch: {
        workspace: {
          ...fixture.workspace,
          customEmoji: [
            { name: ":ship_it:", meaning: "a".repeat(CUSTOM_EMOJI_CAPTION_MAX_LENGTH + 1) },
          ],
        },
      },
    },
    {
      name: "a custom emoji name with capitals",
      patch: {
        workspace: { ...fixture.workspace, customEmoji: [{ name: ":ShipIt:", meaning: null }] },
      },
    },
    {
      name: "a bookmark href past its length",
      patch: {
        circles: [
          {
            ...fixture.circles[0],
            bookmarks: [
              { name: "Long", href: `https://example.com/${"a".repeat(2048)}`, folder: null },
            ],
          },
        ],
      },
    },
  ])("rejects $name", ({ patch }) => {
    expect(Either.isLeft(decode({ ...fixture, ...patch }))).toBe(true);
  });
});

describe("MemoryMessageIdentitySchema", () => {
  it.each([
    {
      kind: "agentConversation",
      identity: {
        handle: "s1",
        kind: "agentConversation",
        conversationId: "conversation_1",
        messageId: null,
        eventId: "event_1",
        authorMemberId: null,
      },
    },
    {
      kind: "codingCommand",
      identity: {
        handle: "s2",
        kind: "codingCommand",
        conversationId: "conversation_1",
        codingCommandId: "command_1",
        authorMemberId: null,
      },
    },
    {
      kind: "post",
      identity: { handle: "s3", kind: "post", postId: "post_1", authorMemberId: "member_1" },
    },
    {
      kind: "reply",
      identity: {
        handle: "s4",
        kind: "reply",
        postId: "post_1",
        replyId: "reply_1",
        authorMemberId: "member_1",
      },
    },
    {
      kind: "call",
      identity: {
        handle: "s5",
        kind: "call",
        callId: "call_1",
        postId: "post_1",
        transcriptVersion: 1,
        segment: { id: "segment_1", seq: 3, startMs: 12_400 },
        authorMemberId: null,
      },
    },
  ])("decodes a $kind identity", ({ identity }) => {
    expect(Schema.decodeUnknownSync(MemoryMessageIdentitySchema)(identity)).toStrictEqual(identity);
  });

  it("rejects a call identity without its segment", () => {
    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(MemoryMessageIdentitySchema)({
          handle: "s5",
          kind: "call",
          callId: "call_1",
          postId: "post_1",
          transcriptVersion: 1,
          authorMemberId: null,
        }),
      ),
    ).toBe(true);
  });

  it("rejects a coding command without its command id", () => {
    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(MemoryMessageIdentitySchema)({
          handle: "s2",
          kind: "codingCommand",
          conversationId: "conversation_1",
          authorMemberId: null,
        }),
      ),
    ).toBe(true);
  });
});
