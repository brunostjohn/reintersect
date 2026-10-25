import type { RecentActivityEntry } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser, RecentActivity } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Schema, TestClock } from "effect";
import { vi } from "vitest";
import { memberActorRow } from "#testFixtures/actors";
import { GetRecentActivityLive } from "./getRecentActivity";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const NOW = Date.parse("2026-09-01T12:00:00Z");
const HOUR = 60 * 60 * 1000;
const url = (path: string) => new URL(path, appUrl).toString();

class RecentActivityStoreError extends Schema.TaggedError<RecentActivityStoreError>()(
  "RecentActivityStoreError",
  { message: Schema.String },
) {}

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const circle = { id: "circle-1", name: "Frens", slug: "frens", emoji: "🌱" };
const author = { user: { firstName: "Ada", lastName: "Lovelace", name: null } };
const actor = memberActorRow({ id: "member-1", user: { firstName: "Ada", lastName: "Lovelace" } });

const postRow = (id: string, title: string) => ({
  id,
  title: doc(title),
  content: doc(`${title} body`),
  author: actor,
  team: circle,
});

const emptyDoc = { type: "doc", content: [{ type: "paragraph" }] };

const chatPost = {
  id: "post-c",
  title: emptyDoc,
  aiGeneratedTitle: null,
  fromChat: true,
  card: { titleText: "Launch date", phase: "agreed" },
  team: circle,
};

const commentRow = (id: string, text: string, post: typeof chatPost | null = null) => ({
  id,
  repliesToId: null,
  content: doc(text),
  author: actor,
  team: circle,
  post,
});

const viewed = (postId: string, at: number): RecentActivityEntry => ({
  kind: "postViewed",
  postId,
  at,
});

interface StubOptions {
  readonly entries?: ReadonlyArray<RecentActivityEntry>;
  readonly posts?: ReadonlyArray<unknown>;
  readonly replies?: ReadonlyArray<unknown>;
  readonly messages?: ReadonlyArray<unknown>;
  readonly members?: ReadonlyArray<unknown>;
  readonly circles?: ReadonlyArray<unknown>;
  readonly searches?: ReadonlyArray<unknown>;
  readonly customEmojis?: ReadonlyArray<unknown>;
  readonly listFailure?: boolean;
}

const makeStubs = ({
  entries = [],
  posts = [],
  replies = [],
  messages = [],
  members = [],
  circles = [],
  searches = [],
  customEmojis = [],
  listFailure = false,
}: StubOptions) => {
  const findPosts = vi.fn(() => Effect.succeed(posts));
  const findReplies = vi.fn(() => Effect.succeed(replies));
  const findMessages = vi.fn(() => Effect.succeed(messages));
  const findMembers = vi.fn(() => Effect.succeed(members));
  const findCircles = vi.fn(() => Effect.succeed(circles));
  const findSearches = vi.fn(() => Effect.succeed(searches));
  const findCustomEmojis = vi.fn(() => Effect.succeed(customEmojis));
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, SUBJECT),
    Layer.succeed(RecentActivity, {
      list: () =>
        listFailure
          ? Effect.fail(new RecentActivityStoreError({ message: "redis down" }))
          : Effect.succeed(entries),
      record: () => Effect.void,
    } as never),
    Layer.succeed(PrismaService, {
      teamMessageBoardPost: { findMany: findPosts },
      teamMessageBoardPostComment: { findMany: findReplies },
      memberChatMessage: { findMany: findMessages },
      member: { findMany: findMembers },
      team: { findMany: findCircles },
      searchQuery: { findMany: findSearches },
      customEmoji: { findMany: findCustomEmojis },
    } as never),
  );

  return {
    layer,
    findPosts,
    findReplies,
    findMessages,
    findMembers,
    findCircles,
    findSearches,
    findCustomEmojis,
  };
};

describe("GetRecentActivity", () => {
  it.effect("collapses consecutive views of one post and keeps interleaved ones apart", () => {
    const { layer } = makeStubs({
      entries: [
        viewed("post-a", NOW - 2 * HOUR),
        viewed("post-a", NOW - 3 * HOUR),
        viewed("post-a", NOW - 4 * HOUR),
        viewed("post-b", NOW - 5 * HOUR),
        viewed("post-a", NOW - 6 * HOUR),
      ],
      posts: [postRow("post-a", "Alpha"), postRow("post-b", "Beta")],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* GetRecentActivityLive({});

      expect(result.now).toStrictEqual(new Date(NOW));
      expect(result.entries).toMatchObject([
        {
          kind: "postViewed",
          count: 3,
          at: new Date(NOW - 2 * HOUR),
          ago: "2 hours ago",
          post: {
            postId: "post-a",
            title: "Alpha",
            snippet: "Alpha body",
            authorName: "Ada Lovelace",
            url: url("/circles/frens/conversation/post-a"),
            circle,
          },
        },
        { kind: "postViewed", count: 1, post: { postId: "post-b" } },
        { kind: "postViewed", count: 1, post: { postId: "post-a" } },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("applies the limit after collapsing and honours the kinds filter", () => {
    const { layer, findSearches } = makeStubs({
      entries: [
        viewed("post-a", NOW - 1000),
        viewed("post-a", NOW - 2000),
        { kind: "postCreated", postId: "post-b", at: NOW - 3000 },
        {
          kind: "reactionGiven",
          target: { type: "post", id: "post-b" },
          emoji: "🔥",
          at: NOW - 4000,
        },
      ],
      posts: [postRow("post-a", "Alpha"), postRow("post-b", "Beta")],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const limited = yield* GetRecentActivityLive({ limit: 2 });
      const filtered = yield* GetRecentActivityLive({ kinds: ["postCreated"] });

      expect(limited.entries.map(({ kind }) => kind)).toStrictEqual(["postViewed", "postCreated"]);
      expect(filtered.entries).toMatchObject([{ kind: "postCreated", post: { postId: "post-b" } }]);
      expect(findSearches).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("names custom emoji reactions by their workspace shortcode", () => {
    const { layer, findCustomEmojis } = makeStubs({
      entries: [
        {
          kind: "reactionGiven",
          target: { type: "post", id: "post-a" },
          emoji: "custom:emoji-1",
          at: NOW - 1000,
        },
        {
          kind: "reactionGiven",
          target: { type: "post", id: "post-a" },
          emoji: "custom:emoji-gone",
          at: NOW - 2000,
        },
      ],
      posts: [postRow("post-a", "Alpha")],
      customEmojis: [{ id: "emoji-1", name: "shipitnow" }],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* GetRecentActivityLive({});

      expect(result.entries).toMatchObject([
        { kind: "reactionGiven", emoji: ":shipitnow:", target: { type: "post" } },
        { kind: "reactionGiven", emoji: "[custom emoji]", target: { type: "post" } },
      ]);
      expect(findCustomEmojis).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: SUBJECT.orgId, id: { in: ["emoji-1", "emoji-gone"] } },
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("hides agent conversation views and drops targets outside the member's circles", () => {
    const { layer, findPosts } = makeStubs({
      entries: [
        { kind: "agentConversationViewed", conversationId: "conversation-1", at: NOW - 1000 },
        viewed("post-secret", NOW - 2000),
        viewed("post-a", NOW - 3000),
      ],
      posts: [postRow("post-a", "Alpha")],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* GetRecentActivityLive({});

      expect(result.entries).toMatchObject([{ kind: "postViewed", post: { postId: "post-a" } }]);
      expect(findPosts).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { in: ["post-secret", "post-a"] },
            team: expect.objectContaining({
              orgId: SUBJECT.orgId,
              teamMembers: expect.objectContaining({
                some: expect.objectContaining({ disabled: false, memberId: SUBJECT.memberId }),
              }),
            }),
          }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("merges searches by time and hydrates what was picked", () => {
    const { layer, findCircles } = makeStubs({
      entries: [viewed("post-a", NOW - 1000), viewed("post-b", NOW - 3000)],
      posts: [postRow("post-a", "Alpha"), postRow("post-b", "Beta")],
      circles: [{ id: "circle-2", name: "Launch", slug: "launch" }],
      searches: [
        {
          query: "roadmap",
          createdAt: new Date(NOW - 2000),
          selectedPostId: "post-b",
          selectedCircleId: null,
          selectedMemberId: null,
        },
        {
          query: "launch",
          createdAt: new Date(NOW - 4000),
          selectedPostId: null,
          selectedCircleId: "circle-2",
          selectedMemberId: null,
        },
      ],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* GetRecentActivityLive({});

      expect(result.entries).toMatchObject([
        { kind: "postViewed", post: { postId: "post-a" } },
        {
          kind: "searched",
          query: "roadmap",
          selected: {
            type: "post",
            title: "Beta",
            url: url("/circles/frens/conversation/post-b"),
          },
        },
        { kind: "postViewed", post: { postId: "post-b" } },
        {
          kind: "searched",
          query: "launch",
          selected: { type: "circle", name: "Launch", url: url("/circles/launch") },
        },
      ]);
      expect(findCircles).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { in: ["circle-2"] }, orgId: SUBJECT.orgId }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("renders direct messages with the counterpart and a snippet only for sent ones", () => {
    const bob = { user: { firstName: "Bob", lastName: null, name: null } };
    const { layer, findMessages, findMembers } = makeStubs({
      entries: [
        { kind: "dmSent", messageId: "message-1", toMemberId: "member-2", at: NOW - 1000 },
        { kind: "dmViewed", memberId: "member-2", at: NOW - 2000 },
        {
          kind: "reactionGiven",
          target: { type: "dm", id: "message-2" },
          emoji: "❤️",
          at: NOW - 3000,
        },
      ],
      messages: [
        {
          id: "message-1",
          content: doc("hey bob"),
          fromMemberId: SUBJECT.memberId,
          toMemberId: "member-2",
          fromMember: author,
          toMember: bob,
        },
        {
          id: "message-2",
          content: doc("hi ada"),
          fromMemberId: "member-2",
          toMemberId: SUBJECT.memberId,
          fromMember: bob,
          toMember: author,
        },
      ],
      members: [{ id: "member-2", ...bob }],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* GetRecentActivityLive({});

      expect(result.entries).toMatchObject([
        {
          kind: "dmSent",
          message: {
            messageId: "message-1",
            counterpartName: "Bob",
            snippet: "hey bob",
            url: url("/people/member-2#message-message-1"),
          },
        },
        {
          kind: "dmViewed",
          memberId: "member-2",
          counterpartName: "Bob",
          url: url("/people/member-2"),
        },
        {
          kind: "reactionGiven",
          emoji: "❤️",
          target: { type: "dm", message: { messageId: "message-2", counterpartName: "Bob" } },
        },
      ]);
      expect(result.entries[1]).not.toHaveProperty("snippet");
      expect(findMessages).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            uploadStaged: false,
            OR: [{ fromMemberId: SUBJECT.memberId }, { toMemberId: SUBJECT.memberId }],
          }),
        }),
      );
      expect(findMembers).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ organizationId: SUBJECT.orgId, deactivated: false }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("hydrates chat sends, edits, circle views and reactions on unfiled messages", () => {
    const { layer, findReplies, findCircles } = makeStubs({
      entries: [
        {
          kind: "chatMessageSent",
          messageId: "message-1",
          teamId: circle.id,
          postId: null,
          at: NOW - 1000,
        },
        { kind: "circleViewed", teamId: circle.id, view: "board", at: NOW - 2000 },
        { kind: "chatMessageEdited", messageId: "message-2", teamId: circle.id, at: NOW - 3000 },
        {
          kind: "reactionGiven",
          target: { type: "reply", id: "message-1" },
          emoji: "🎉",
          at: NOW - 4000,
        },
        {
          kind: "chatMessageSent",
          messageId: "message-2",
          teamId: circle.id,
          postId: null,
          at: NOW - 5000,
        },
      ],
      replies: [
        commentRow("message-1", "ship it friday"),
        commentRow("message-2", "moved to tuesday", chatPost),
      ],
      circles: [circle],
    });
    const filed = {
      postId: "post-c",
      title: "Launch date",
      phase: "agreed",
      url: url("/circles/frens/conversation/post-c"),
    };

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* GetRecentActivityLive({});

      expect(result.entries).toMatchObject([
        {
          kind: "chatMessageSent",
          count: 1,
          message: {
            messageId: "message-1",
            snippet: "ship it friday",
            authorName: "Ada Lovelace",
            url: url("/circles/frens#chat-message-1"),
            circle,
            conversation: null,
          },
        },
        { kind: "circleViewed", circle, view: "board", url: url("/circles/frens/board") },
        {
          kind: "chatMessageEdited",
          message: { messageId: "message-2", conversation: filed },
        },
        {
          kind: "reactionGiven",
          emoji: "🎉",
          target: { type: "chatMessage", message: { messageId: "message-1", conversation: null } },
        },
        {
          kind: "chatMessageSent",
          message: {
            messageId: "message-2",
            url: url("/circles/frens#chat-message-2"),
            conversation: filed,
          },
        },
      ]);
      expect(findReplies).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            uploadStaged: false,
            id: { in: ["message-1", "message-2"] },
            OR: [
              { post: { team: expect.objectContaining({ orgId: SUBJECT.orgId }) } },
              { postId: null, team: expect.objectContaining({ orgId: SUBJECT.orgId }) },
            ],
          },
        }),
      );
      expect(findCircles).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { in: [circle.id] }, orgId: SUBJECT.orgId }),
        }),
      );

      const filtered = yield* GetRecentActivityLive({ kinds: ["chatMessageSent", "circleViewed"] });

      expect(filtered.entries.map(({ kind }) => kind)).toStrictEqual([
        "chatMessageSent",
        "circleViewed",
        "chatMessageSent",
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("drops chat activity and circle views the member can no longer read", () => {
    const { layer } = makeStubs({
      entries: [
        { kind: "circleViewed", teamId: "circle-secret", view: "chat", at: NOW - 1000 },
        {
          kind: "chatMessageSent",
          messageId: "message-secret",
          teamId: "circle-secret",
          postId: null,
          at: NOW - 2000,
        },
        viewed("post-a", NOW - 3000),
      ],
      posts: [postRow("post-a", "Alpha")],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* GetRecentActivityLive({});

      expect(result.entries).toMatchObject([{ kind: "postViewed", post: { postId: "post-a" } }]);
      expect(result.entries).toHaveLength(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("titles a chat-made Conversation by its card and carries its phase", () => {
    const { layer } = makeStubs({
      entries: [
        viewed("post-c", NOW - 1000),
        { kind: "replyCreated", replyId: "reply-1", postId: "post-c", at: NOW - 2000 },
      ],
      posts: [{ ...chatPost, content: emptyDoc, author: actor }],
      replies: [commentRow("reply-1", "agreed, tuesday", chatPost)],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const result = yield* GetRecentActivityLive({});

      expect(result.entries).toMatchObject([
        {
          kind: "postViewed",
          post: { postId: "post-c", title: "Launch date", phase: "agreed", snippet: "" },
        },
        {
          kind: "replyCreated",
          reply: {
            replyId: "reply-1",
            url: url("/circles/frens/conversation/post-c#reply-reply-1"),
            post: { postId: "post-c", title: "Launch date", phase: "agreed", circle },
          },
        },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("reports a store failure as a safe tool failure", () => {
    const { layer } = makeStubs({ listFailure: true });

    return Effect.gen(function* () {
      const exit = yield* GetRecentActivityLive({}).pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: { _tag: "Fail", error: { _tag: "ToolExecutionFailedError" } },
      });
    }).pipe(Effect.provide(layer));
  });
});
