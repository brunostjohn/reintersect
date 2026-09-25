import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services";
import { Cause, Effect, Layer, Logger, Option } from "effect";
import { vi } from "vitest";
import { gatherDecisionConversation } from "#decisions/gather";
import { appActorRow, memberActorRow } from "#testFixtures/actors";

const document = (content: JSONContent[]): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

const memoryLayer = Layer.mergeAll(
  Layer.succeed(AgentMemory, {
    entities: { page: () => Effect.succeed({ entity: "", facts: [] }) },
  } as never),
  Layer.succeed(PosthogService, { isFeatureEnabled: () => Effect.succeed(false) } as never),
);

describe("decision conversation gathering", () => {
  it.effect("resolves organization members including deactivated members", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "member-in-organization",
          deactivated: true,
          user: { name: "Canonical Name", email: "canonical@example.com" },
        },
      ]),
    );
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: { findMany },
        team: { findFirst: () => Effect.succeed(null) },
      } as never),
      memoryLayer,
    );
    const post = {
      id: "post-1",
      team: { orgId: "organization-1" },
      author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
      createdAt: new Date("2026-08-14T17:00:00.000Z"),
      reactions: [],
      title: document([
        {
          type: "mention",
          attrs: {
            id: "member-in-organization",
            itemType: "person",
            text: "Spoofed Name",
          },
        },
        { type: "text", text: " and " },
        {
          type: "mention",
          attrs: {
            id: "member-outside-organization",
            itemType: "person",
            text: "Outside Member",
          },
        },
      ]),
      content: document([{ type: "text", text: "Decision discussion" }]),
    } as never;

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post,
        comments: [],
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "member-in-organization",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(findMany).toHaveBeenCalledWith({
        where: {
          id: {
            in: ["member-in-organization", "member-outside-organization"],
          },
          organizationId: "organization-1",
        },
        include: { user: true },
      });
      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
        {
          memberId: "member-in-organization",
          displayName: "Canonical Name",
          firstName: "Canonical Name",
        },
      ]);
      expect(conversation.resolution?.resolverMemberId).toBe("member-in-organization");
      expect(JSON.stringify(conversation)).not.toContain("member-outside-organization");
      expect(JSON.stringify(conversation)).not.toContain("Spoofed Name");
    }).pipe(Effect.provide(layer));
  });

  it.effect("preserves only authorized circle and post mentions as typed references", () => {
    const longCircleName = "L".repeat(501);
    const longCircleDescription = "D".repeat(1001);
    const longPostContext = "P".repeat(201);
    const circles = vi.fn(() =>
      Effect.succeed([
        {
          id: "circle-1",
          name: longCircleName,
          emoji: "🚀",
          description: longCircleDescription,
        },
      ]),
    );
    const posts = vi.fn(() =>
      Effect.succeed([
        {
          id: "circle-1",
          title: document([{ type: "text", text: "Canonical rollout plan" }]),
          aiGeneratedSummary: "Older generated summary",
          currentDecision: {
            titleText: "Approve the rollout plan",
            summaryText: "The rollout now proceeds after the readiness review.",
          },
          team: { name: longPostContext, emoji: "🚀" },
        },
        {
          id: "post-invalid-title",
          title: { type: "unsupported-title-node" },
          aiGeneratedSummary: null,
          currentDecision: null,
          team: { name: "Fallback circle", emoji: null },
        },
      ]),
    );
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: { findMany: vi.fn(() => Effect.succeed([])) },
        team: { findMany: circles, findFirst: () => Effect.succeed(null) },
        teamMessageBoardPost: { findMany: posts },
      } as never),
      memoryLayer,
    );
    const post = {
      id: "post-1",
      team: { orgId: "organization-1" },
      author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
      createdAt: new Date("2026-08-14T17:00:00.000Z"),
      reactions: [],
      title: document([
        { type: "text", text: "Plan in " },
        {
          type: "mention",
          attrs: { id: "circle-1", itemType: "circle", text: "Old launch label" },
        },
        { type: "text", text: " and " },
        {
          type: "mention",
          attrs: { id: "circle-outside", itemType: "circle", text: "Outside" },
        },
      ]),
      content: document([
        { type: "text", text: "Read " },
        {
          type: "mention",
          attrs: {
            id: "circle-1",
            itemType: "post",
            text: "Rollout plan",
            emoji: "old",
            contextLabel: "Old circle",
          },
        },
        { type: "text", text: ", then revisit " },
        {
          type: "mention",
          attrs: { id: "circle-1", itemType: "post", text: "Rollout plan" },
        },
        { type: "text", text: ", plus " },
        {
          type: "mention",
          attrs: {
            id: "post-invalid-title",
            itemType: "post",
            text: "Stored fallback title",
          },
        },
      ]),
    } as never;

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post,
        comments: [],
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "author-1",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(conversation.references).toEqual([
        {
          referenceId: "circle-1",
          kind: "circle",
          label: "L".repeat(500),
          emoji: "🚀",
          contextLabel: null,
          description: "D".repeat(1000),
        },
        {
          referenceId: "circle-1",
          kind: "post",
          label: "Canonical rollout plan",
          emoji: "🚀",
          contextLabel: "P".repeat(200),
          context: {
            type: "decision",
            title: "Approve the rollout plan",
            summary: "The rollout now proceeds after the readiness review.",
          },
        },
        {
          referenceId: "post-invalid-title",
          kind: "post",
          label: "Stored fallback title",
          emoji: null,
          contextLabel: "Fallback circle",
          context: null,
        },
      ]);
      expect(conversation.title).toEqual([
        { type: "text", text: "Plan in " },
        { type: "reference", kind: "circle", referenceId: "circle-1" },
        { type: "text", text: " and @Outside\n" },
      ]);
      expect(conversation.messages[0]?.content).toEqual([
        { type: "text", text: "Read " },
        { type: "reference", kind: "post", referenceId: "circle-1" },
        { type: "text", text: ", then revisit " },
        { type: "reference", kind: "post", referenceId: "circle-1" },
        { type: "text", text: ", plus " },
        { type: "reference", kind: "post", referenceId: "post-invalid-title" },
        { type: "text", text: "\n" },
      ]);
      expect(circles).toHaveBeenCalledWith({
        where: {
          id: { in: ["circle-1", "circle-outside"] },
          orgId: "organization-1",
          teamMembers: { some: { memberId: "author-1", disabled: false } },
        },
        select: { id: true, name: true, emoji: true, description: true },
      });
      expect(posts).toHaveBeenCalledWith({
        where: {
          id: { in: ["circle-1", "post-invalid-title"] },
          team: {
            orgId: "organization-1",
            teamMembers: { some: { memberId: "author-1", disabled: false } },
          },
        },
        select: {
          id: true,
          title: true,
          aiGeneratedSummary: true,
          currentDecision: { select: { titleText: true, summaryText: true } },
          team: { select: { name: true, emoji: true } },
        },
      });
    }).pipe(Effect.provide(layer));
  });

  const resolutionPost = {
    id: "post-1",
    team: { orgId: "organization-1" },
    author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
    createdAt: new Date("2026-08-14T17:00:00.000Z"),
    reactions: [],
    title: document([{ type: "text", text: "Decision" }]),
    content: document([{ type: "text", text: "Decision discussion" }]),
  };

  interface ResolutionGatherOptions {
    requestedByMemberId: string;
    anchorReplyId?: Option.Option<string>;
    resolutionNote?: Option.Option<{
      readonly messageId: string;
      readonly createdAt: string;
      readonly document: JSONContent;
    }>;
    comments?: readonly unknown[];
    fetchedMembers?: readonly unknown[];
    customEmojiRows?: readonly unknown[];
    post?: unknown;
  }

  const gatherWithResolution = (options: ResolutionGatherOptions) =>
    gatherDecisionConversation({
      post: (options.post ?? resolutionPost) as never,
      comments: (options.comments ?? []) as never,
      anchorReplyId: options.anchorReplyId ?? Option.none(),
      resolutionNote: options.resolutionNote ?? Option.none(),
      requestedByMemberId: options.requestedByMemberId,
      referenceTime: "2026-08-14T18:00:00.000Z",
      timezone: "UTC",
    }).pipe(
      Effect.provide(
        Layer.merge(
          Layer.succeed(PrismaService, {
            member: { findMany: vi.fn(() => Effect.succeed(options.fetchedMembers ?? [])) },
            team: { findFirst: () => Effect.succeed(null) },
            customEmoji: {
              findMany: vi.fn(() => Effect.succeed(options.customEmojiRows ?? [])),
            },
          } as never),
          memoryLayer,
        ),
      ),
    );

  it.effect("uses profile names when the canonical user name is blank", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        post: {
          ...resolutionPost,
          author: memberActorRow({
            id: "author-1",
            user: { name: " ", firstName: "Austin", lastName: "Powers" },
          }),
        },
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Austin Powers", firstName: "Austin" },
      ]);
    }),
  );

  it.effect("records a participating resolver and resolve mode without an anchor", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
      ]);
      expect(conversation.resolution).toEqual({ resolverMemberId: "author-1", mode: "resolve" });
    }),
  );

  it.effect("marks reply_and_resolve when the run is anchored to a closing reply", () =>
    Effect.gen(function* () {
      const comments = [
        {
          id: "reply-1",
          author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
          repliesToId: null,
          createdAt: new Date("2026-08-14T17:30:00.000Z"),
          reactions: [],
          content: document([{ type: "text", text: "Sounds good, let's do it" }]),
        },
      ];
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        anchorReplyId: Option.some("reply-1"),
        comments,
      });

      expect(conversation.resolution).toEqual({
        resolverMemberId: "author-1",
        mode: "reply_and_resolve",
      });
    }),
  );

  it.effect("keeps emoji-only replies as written content", () =>
    Effect.gen(function* () {
      const reply = (id: string, content: JSONContent) => ({
        id,
        author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
        repliesToId: null,
        createdAt: new Date("2026-08-14T17:30:00.000Z"),
        reactions: [],
        content: document([content]),
      });
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        comments: [
          reply("reply-standard", { type: "emoji", attrs: { name: "thumbsup" } }),
          reply("reply-custom", {
            type: "customEmoji",
            attrs: { id: "emoji-1", name: "ship_it" },
          }),
        ],
      });

      expect(conversation.messages.slice(1).map((message) => message.content)).toEqual([
        [{ type: "text", text: "👍\n" }],
        [{ type: "text", text: ":ship_it:\n" }],
      ]);
      expect(JSON.stringify(conversation)).not.toContain("(no written content)");
    }),
  );

  it.effect("attaches reactions, adds reactors to the members and builds the emoji legend", () => {
    const memberFindMany = vi.fn(() =>
      Effect.succeed([
        { id: "reactor-1", user: { name: "Reacting Member", email: "reactor@example.com" } },
      ]),
    );
    const customEmojiFindMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "emoji-ship",
          name: "ship_it",
          activeName: "ship_it",
          meaning: "approved, ready to ship",
          caption: null,
          deletedAt: null,
        },
      ]),
    );
    const reaction = (emoji: string, memberId: string, minute: number) => ({
      emoji,
      createdAt: new Date(Date.UTC(2026, 7, 14, 17, minute)),
      createdByTeamMember: { memberId },
    });
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: { findMany: memberFindMany },
        team: { findFirst: () => Effect.succeed(null) },
        customEmoji: { findMany: customEmojiFindMany },
      } as never),
      memoryLayer,
    );

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post: {
          ...resolutionPost,
          reactions: [reaction("custom:emoji-ship", "reactor-1", 5), reaction("👍", "author-1", 6)],
        } as never,
        comments: [
          {
            id: "reply-1",
            author: resolutionPost.author,
            repliesToId: null,
            createdAt: new Date("2026-08-14T17:30:00.000Z"),
            reactions: [reaction("👍", "reactor-1", 35)],
            content: document([{ type: "text", text: "Ready when you are" }]),
          },
          {
            id: "reply-2",
            author: resolutionPost.author,
            repliesToId: null,
            createdAt: new Date("2026-08-14T17:40:00.000Z"),
            reactions: [],
            content: document([{ type: "text", text: "Following up" }]),
          },
        ] as never,
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "author-1",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(memberFindMany).toHaveBeenCalledWith({
        where: {
          id: { in: expect.arrayContaining(["author-1", "reactor-1"]) },
          organizationId: "organization-1",
        },
        include: { user: true },
      });
      expect(conversation.members).toContainEqual({
        memberId: "reactor-1",
        displayName: "Reacting Member",
        firstName: "Reacting Member",
      });
      expect(conversation.messages.map((message) => message.reactions)).toEqual([
        [
          { emoji: ":ship_it:", count: 1, memberIds: ["reactor-1"] },
          { emoji: "👍", count: 1, memberIds: ["author-1"] },
        ],
        [{ emoji: "👍", count: 1, memberIds: ["reactor-1"] }],
        undefined,
      ]);
      expect(conversation.messages[2]).not.toHaveProperty("reactions");
      expect(conversation.customEmoji).toEqual([
        { name: ":ship_it:", meaning: "approved, ready to ship", removed: false },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("omits reactions and the emoji legend when the thread has neither", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({ requestedByMemberId: "author-1" });

      expect(conversation.messages[0]).not.toHaveProperty("reactions");
      expect(conversation).not.toHaveProperty("customEmoji");
    }),
  );

  it.effect("captures a rich resolution note as a citable Decision message", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        resolutionNote: Option.some({
          messageId: "decision-1",
          createdAt: "2026-08-14T17:45:00.000Z",
          document: document([
            { type: "text", text: "Ship this with " },
            {
              type: "mention",
              attrs: { id: "owner-1", itemType: "person", text: "Spoofed owner" },
            },
          ]),
        }),
        fetchedMembers: [
          { id: "owner-1", user: { name: "Canonical Owner", email: "owner@example.com" } },
        ],
      });

      expect(conversation.resolution).toEqual({ resolverMemberId: "author-1", mode: "resolve" });
      expect(conversation.messages.at(-1)).toMatchObject({
        messageId: "decision-1",
        kind: "resolution_note",
        authorMemberId: "author-1",
        parentMessageId: "post-1",
        createdAt: "2026-08-14T17:45:00.000Z",
        content: expect.arrayContaining([
          { type: "text", text: "Ship this with " },
          { type: "personMention", memberId: "owner-1" },
        ]),
      });
      expect(conversation.members).toContainEqual({
        memberId: "owner-1",
        displayName: "Canonical Owner",
        firstName: "Canonical Owner",
      });
      expect(JSON.stringify(conversation)).not.toContain("Spoofed owner");
    }),
  );

  it.effect("dies when the resolver does not belong to the organization", () =>
    Effect.gen(function* () {
      const cause = yield* gatherWithResolution({
        requestedByMemberId: "outsider-1",
        resolutionNote: Option.some({
          messageId: "decision-1",
          createdAt: "2026-08-14T17:45:00.000Z",
          document: document([{ type: "text", text: "Ship it" }]),
        }),
      }).pipe(Effect.sandbox, Effect.flip);

      expect(Cause.pretty(cause)).toContain(
        "Decision resolver is not a member of the post organization",
      );
    }),
  );
  it.effect("adds a non-participating organization resolver to the members", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "lurker-1",
        fetchedMembers: [
          { id: "lurker-1", user: { name: "Lurking Resolver", email: "lurker@example.com" } },
        ],
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
        { memberId: "lurker-1", displayName: "Lurking Resolver", firstName: "Lurking Resolver" },
      ]);
      expect(conversation.resolution).toEqual({ resolverMemberId: "lurker-1", mode: "resolve" });
    }),
  );

  it.effect("adds one synthetic app member per app actor without a missing-name warning", () => {
    const messages: Array<string> = [];
    const captureLogger = Logger.make(({ message }) => {
      messages.push(String(message));
    });
    const appAuthor = appActorRow({ id: "actor-app-1", streamName: "GitHub" });
    const replier = memberActorRow({
      id: "member-1",
      user: { name: "Ada Lovelace", firstName: "Ada" },
    });
    const comments = [
      {
        id: "reply-app",
        author: appAuthor,
        repliesToId: null,
        createdAt: new Date("2026-08-14T17:10:00.000Z"),
        reactions: [],
        content: document([{ type: "text", text: "CI passed" }]),
      },
      {
        id: "reply-member",
        author: replier,
        repliesToId: null,
        createdAt: new Date("2026-08-14T17:20:00.000Z"),
        reactions: [],
        content: document([{ type: "text", text: "Merging it" }]),
      },
    ];

    return Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "member-1",
        post: { ...resolutionPost, author: appAuthor },
        comments,
      });

      expect(conversation.members).toContainEqual({
        memberId: "actor-app-1",
        displayName: "GitHub",
        kind: "app",
      });
      expect(
        conversation.members.filter((member) => member.memberId === "actor-app-1"),
      ).toHaveLength(1);
      expect(conversation.members).toContainEqual({
        memberId: "member-1",
        displayName: "Ada Lovelace",
        firstName: "Ada",
      });
      expect(conversation.messages.map((message) => message.authorMemberId)).toEqual([
        "actor-app-1",
        "actor-app-1",
        "member-1",
      ]);
      expect(conversation.resolution?.resolverMemberId).toBe("member-1");
      expect(messages.some((message) => message.includes("missing a name"))).toBe(false);
    }).pipe(Effect.provide(Logger.replace(Logger.defaultLogger, captureLogger)));
  });

  it.effect("dies when the resolver is an app actor", () =>
    Effect.gen(function* () {
      const cause = yield* gatherWithResolution({
        requestedByMemberId: "actor-app-1",
        post: { ...resolutionPost, author: appActorRow({ id: "actor-app-1" }) },
      }).pipe(Effect.sandbox, Effect.flip);

      expect(Cause.pretty(cause)).toContain(
        "Decision resolver is not a member of the post organization",
      );
    }),
  );

  it.effect("reports the domain error before decoding an oversized conversation", () =>
    Effect.gen(function* () {
      const error = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        post: {
          ...resolutionPost,
          content: document([{ type: "text", text: "x".repeat(200_001) }]),
        },
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "DecisionConversationTooLargeError",
        conversationId: "post-1",
      });
    }),
  );
});
