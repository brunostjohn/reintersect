import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  DecisionSourceMaterial,
  PosthogService,
} from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { ReadConversationLive } from "#ai/tools/readConversation";
import { gatherDecisionConversation } from "#decisions/gather";
import { memberActorRow } from "#testFixtures/actors";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const attrs = {
  id: "poll-1",
  question: "Which day?",
  options: [
    { id: "monday", label: "Monday" },
    { id: "tuesday", label: "Tuesday" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: true,
};
const author = memberActorRow({
  id: "member-1",
  user: { name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace" },
});
const post = {
  id: "post-1",
  teamId: "team-1",
  title: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Launch" }] }],
  },
  content: { type: "doc", content: [{ type: "poll", attrs }] },
  author,
  createdAt: new Date("2026-09-01T12:00:00Z"),
  reactions: [],
  team: { id: "team-1", orgId: "org-1", slug: "launch", name: "Launch", emoji: "🚀" },
  currentDecision: null,
  counts: { commentCount: 1, eventCount: 0, updatedAt: new Date("2026-09-01T12:01:00Z") },
  appStreamId: null,
  comments: [{ id: "reply-1", createdAt: new Date("2026-09-01T12:01:00Z") }],
};
const reply = {
  id: "reply-1",
  postId: "post-1",
  content: { type: "doc", content: [{ type: "poll", attrs: { ...attrs, id: "poll-2" } }] },
  author,
  createdAt: new Date("2026-09-01T12:01:00Z"),
  reactions: [],
  repliesToId: null,
};
const polls = ["poll-1", "poll-2"].map((id) => ({
  ...attrs,
  id,
  postId: "post-1",
  commentId: id === "poll-2" ? "reply-1" : null,
  closedAt: null,
  votes: [
    {
      optionId: "monday",
      memberId: "member-1",
      member: {
        id: "member-1",
        user: { name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace" },
      },
    },
  ],
}));
const fixture = () => {
  const findPolls = vi.fn(() => Effect.succeed(polls));
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    MemorySchedulingNoop,
    Layer.succeed(
      DecisionSourceMaterial,
      DecisionSourceMaterial.make({ read: () => Effect.die("Unexpected material read") }),
    ),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({ capture: () => Effect.void }),
    } as never),
    Layer.succeed(PosthogService, { isFeatureEnabled: () => Effect.succeed(false) } as never),
    Layer.succeed(AgentMemory, { retrieve: () => Effect.succeed([]) } as never),
    Layer.succeed(PrismaService, {
      poll: { findMany: findPolls },
      fileUpload: { findMany: () => Effect.succeed([]) },
      member: {
        findFirst: () => Effect.succeed({ id: "member-1", userId: "user-1" }),
        findMany: () => Effect.succeed([{ id: "member-1", user: author.member?.user }]),
      },
      memberAgentConversation: { findFirst: () => Effect.succeed(null) },
      team: { count: () => Effect.succeed(0) },
      call: {
        findFirst: () => Effect.succeed(null),
        findMany: () => Effect.succeed([]),
      },
      teamMessageBoardPost: {
        findUnique: () => Effect.succeed(post),
        findFirst: () => Effect.succeed(post),
      },
      teamMessageBoardPostComment: { findMany: () => Effect.succeed([reply]) },
      teamMessageBoardPostReaction: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostCommentReaction: { findMany: () => Effect.succeed([]) },
      postReplyHint: { findMany: () => Effect.succeed([]) },
      proactiveMessage: { findMany: () => Effect.succeed([]) },
      referenceContext: { findMany: () => Effect.succeed([]) },
      postLink: { findMany: () => Effect.succeed([]) },
      postResource: { findMany: () => Effect.succeed([]) },
    } as never),
  );
  return { layer, findPolls };
};

describe("poll results in conversation consumers", () => {
  it.effect("hydrates poll results in the conversation reader", () => {
    const { layer } = fixture();
    return Effect.gen(function* () {
      const conversation = yield* ReadConversationLive({
        conversationId: "post-1",
        position: { kind: "latest" },
      });
      expect(conversation.content).toContain(
        '<Poll id="poll-1" choice="single">\nWhich day?\n- Monday (1 vote: Ada Lovelace)\n- Tuesday (0 votes)\n</Poll>',
      );
      expect(conversation.messages?.[0]?.content).toContain(
        '<Poll id="poll-2" choice="single">\nWhich day?\n- Monday (1 vote: Ada Lovelace)',
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "freezes the gathered Decision evidence while later reads reflect changed votes",
    () => {
      const { layer, findPolls } = fixture();
      return Effect.gen(function* () {
        const gathered = yield* gatherDecisionConversation({
          post: post as never,
          comments: [reply as never],
          anchorReplyId: Option.none(),
          resolutionNote: Option.none(),
          requestedByMemberId: "member-1",
          referenceTime: "2026-09-01T13:00:00Z",
          timezone: "UTC",
        });
        const snapshot = JSON.stringify(gathered);
        expect(snapshot).toContain("Monday: 1 votes");
        expect(snapshot).toContain("poll poll-2");
        findPolls.mockReturnValue(Effect.succeed(polls.map((poll) => ({ ...poll, votes: [] }))));
        const current = yield* ReadConversationLive({
          conversationId: "post-1",
          position: { kind: "latest" },
        });
        expect(current.content).toContain(
          '<Poll id="poll-1" choice="single">\nWhich day?\n- Monday (0 votes)',
        );
        expect(current.messages[0]?.content).toContain(
          '<Poll id="poll-2" choice="single">\nWhich day?\n- Monday (0 votes)',
        );
        expect(JSON.stringify(gathered)).toBe(snapshot);
      }).pipe(Effect.provide(layer));
    },
  );
});
