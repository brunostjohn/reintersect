import type { ReintersectReferenceTarget } from "#schema/externalReferences/reintersect";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { ExternalReferenceNotFound } from "#schema/externalReferences/index";
import { ReferenceDocumentText, ReintersectReferences } from "./index";

const CREATED = new Date("2026-09-20T10:00:00.000Z");

const UPDATED = new Date("2026-09-24T16:00:00.000Z");

const DECIDED = new Date("2026-09-23T14:00:00.000Z");

const REPLIED = new Date("2026-09-25T09:00:00.000Z");

const SESSION = { memberId: "member_2", orgId: "org_1", userId: "user_2" };

const POST_TARGET = {
  provider: "reintersect",
  kind: "post",
  identifier: "post_1",
  url: "https://app.reintersect.com/circles/product/posts/post_1",
} as ReintersectReferenceTarget;

const MESSAGE_TARGET = {
  provider: "reintersect",
  kind: "message",
  identifier: "message_1",
  url: "https://app.reintersect.com/circles/product#chat-message_1",
} as const satisfies ReintersectReferenceTarget;

const DECISION_TARGET = {
  provider: "reintersect",
  kind: "decision",
  identifier: "decision_1",
  postId: "post_1",
  url: "https://app.reintersect.com/circles/product/posts/post_1#decision-decision_1",
} as ReintersectReferenceTarget;

const AGENT_TARGET = {
  provider: "reintersect",
  kind: "agent",
  identifier: "chat_1",
  url: "https://app.reintersect.com/agents/chat_1",
} as ReintersectReferenceTarget;

const CALL_TARGET = {
  provider: "reintersect",
  kind: "call",
  identifier: "call_1",
  postId: "post_1",
  url: "https://app.reintersect.com/circles/product/conversation/post_1/call/call_1/summary",
} as ReintersectReferenceTarget;

const MIRA = {
  id: "member_1",
  user: { name: "Mira Chen", firstName: null, lastName: null },
};

const POST = {
  title: { type: "doc", text: "Link previews plan" },
  aiGeneratedTitle: null,
  aiGeneratedSummary: "Where previews come from",
  createdAt: CREATED,
  legacyCommentCount: 12,
  legacyEventCount: 12,
  updatedAt: UPDATED,
  counts: null,
  team: { id: "circle_1", name: "Product", slug: "product", emoji: "" },
  author: {
    id: "member_1",
    kind: "member",
    displayName: null,
    avatarUrl: null,
    member: { id: "member_1", userId: "user_1", organizationId: "org_1", user: MIRA.user },
  },
  currentDecision: { id: "decision_1", titleText: "Ship chips first", createdAt: DECIDED },
};

const DECISION = {
  id: "decision_1",
  postId: "post_1",
  titleText: "Ship chips first",
  summaryText: "Chips land before blocks.",
  createdAt: DECIDED,
  post: { teamId: "circle_1", currentDecisionId: "decision_1" },
  resolvedBy: MIRA,
  participants: [{ member: MIRA }],
};

const MESSAGE = {
  content: { type: "doc", text: "A message without a conversation yet" },
  createdAt: CREATED,
  team: POST.team,
  author: POST.author,
};

const CHAT = {
  title: "Crawl budget",
  memberId: "member_1",
  lastMessageAt: UPDATED,
  legacyMessageCount: 8,
  state: null,
  summaries: [{ summary: "Sizing the crawl queue." }],
};

const CALL = {
  title: null,
  postId: "post_1",
  teamId: "circle_1",
  post: { title: { type: "doc", text: "Pricing" }, aiGeneratedTitle: null },
};

interface FixtureOptions {
  readonly message?: unknown;
  readonly post?: unknown;
  readonly decision?: unknown;
  readonly chat?: unknown;
  readonly call?: unknown;
  readonly open?: boolean;
}

const prisma = ({
  message = null,
  call = null,
  chat = null,
  decision = null,
  open = true,
  post = null,
}: FixtureOptions) => {
  const access = () => Effect.succeed(open ? { id: "row_1" } : null);

  return Layer.succeed(PrismaService, {
    team: { findFirst: access },
    call: { findFirst: () => Effect.succeed(call) },
    teamMessageBoardPost: { findFirst: () => Effect.succeed(post) },
    teamMessageBoardPostComment: {
      findFirst: (query: { readonly where: unknown }) => {
        expect(query.where).toStrictEqual({
          id: "message_1",
          internal: false,
          team: { orgId: "org_1" },
          streamEntry: { isNot: null },
        });
        return Effect.succeed(message);
      },
    },
    teamMessageBoardPostDecision: { findFirst: () => Effect.succeed(decision) },
    memberAgentConversation: {
      findFirst: (query: { readonly where: Record<string, unknown> }) =>
        "AND" in query.where ? access() : Effect.succeed(chat),
    },
  } as never);
};

const resolveWith = (
  target: ReintersectReferenceTarget,
  options: FixtureOptions,
  session: typeof SESSION | null = SESSION,
) =>
  Effect.flatMap(ReintersectReferences, (references) =>
    references.resolve({ orgId: "org_1", target, ...(session === null ? {} : { session }) }),
  ).pipe(
    Effect.provide(
      ReintersectReferences.Default.pipe(
        Layer.provide(
          Layer.mergeAll(
            prisma(options),
            Layer.succeed(ReferenceDocumentText, {
              titleText: (document) => (document as { readonly text: string }).text,
            }),
          ),
        ),
      ),
    ),
    Effect.exit,
  );

describe("ReintersectReferences.resolve", () => {
  it.effect("reads an unfiled chat message through its circle permission", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(MESSAGE_TARGET, { message: MESSAGE });

      expect(exit).toStrictEqual(
        Exit.succeed({
          ...MESSAGE_TARGET,
          access: "full",
          title: MESSAGE.content.text,
          description: null,
          circleId: "circle_1",
          circleName: "Product",
          circleSlug: "product",
          circleEmoji: "",
          authorMemberId: "member_1",
          authorName: "Mira Chen",
          createdAt: CREATED.toISOString(),
        }),
      );
    }),
  );

  it.effect("keeps a chat reference generic when the source circle is inaccessible", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(MESSAGE_TARGET, { message: MESSAGE, open: false });

      expect(exit).toStrictEqual(
        Exit.succeed({
          ...MESSAGE_TARGET,
          access: "restricted",
          title: "Message",
          description: null,
        }),
      );
    }),
  );

  it.effect("does not resolve a deleted, internal, or non-stream message", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(MESSAGE_TARGET, {});

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This message is gone" })),
      );
    }),
  );

  it.effect("reads a conversation the viewer can open", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(POST_TARGET, { post: POST });

      expect(exit).toStrictEqual(
        Exit.succeed({
          provider: "reintersect",
          kind: "post",
          access: "full",
          identifier: "post_1",
          url: POST_TARGET.url,
          title: "Link previews plan",
          description: "Where previews come from",
          circleId: "circle_1",
          circleName: "Product",
          circleSlug: "product",
          circleEmoji: null,
          authorMemberId: "member_1",
          authorName: "Mira Chen",
          replyCount: 12,
          createdAt: CREATED.toISOString(),
          lastActivityAt: UPDATED.toISOString(),
          decision: {
            decisionId: "decision_1",
            title: "Ship chips first",
            decidedAt: DECIDED.toISOString(),
          },
        }),
      );
    }),
  );

  it.effect("reads replies and last activity from the conversation's counts row", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(POST_TARGET, {
        post: { ...POST, counts: { commentCount: 15, eventCount: 16, updatedAt: REPLIED } },
      });

      expect(Exit.isSuccess(exit) && exit.value).toMatchObject({
        replyCount: 15,
        lastActivityAt: REPLIED.toISOString(),
      });
    }),
  );

  it.effect("names a restricted conversation with the neutral label only", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(POST_TARGET, { post: POST, open: false });

      expect(exit).toStrictEqual(
        Exit.succeed({
          provider: "reintersect",
          kind: "post",
          access: "restricted",
          identifier: "post_1",
          url: POST_TARGET.url,
          title: "Conversation",
          description: null,
        }),
      );
    }),
  );

  it.effect("skips the access check without a viewer", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(POST_TARGET, { post: POST, open: false }, null);

      expect(Exit.isSuccess(exit) && exit.value.access).toBe("full");
    }),
  );

  it.effect("answers a missing conversation as not found", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(POST_TARGET, {});

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This conversation is gone" })),
      );
    }),
  );

  it.effect("reads a decision with its owners and standing", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(DECISION_TARGET, {
        decision: { ...DECISION, post: { teamId: "circle_1", currentDecisionId: "decision_2" } },
      });

      expect(exit).toStrictEqual(
        Exit.succeed({
          provider: "reintersect",
          kind: "decision",
          access: "full",
          identifier: "decision_1",
          url: DECISION_TARGET.url,
          title: "Ship chips first",
          description: null,
          postId: "post_1",
          circleId: "circle_1",
          status: "superseded",
          outcome: "Chips land before blocks.",
          ownerMemberIds: ["member_1"],
          ownerNames: ["Mira Chen"],
          resolvedByName: "Mira Chen",
          decidedAt: DECIDED.toISOString(),
        }),
      );
    }),
  );

  it.effect("reads an agent chat shared with the viewer", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(AGENT_TARGET, { chat: CHAT });

      expect(exit).toStrictEqual(
        Exit.succeed({
          provider: "reintersect",
          kind: "agent",
          access: "full",
          identifier: "chat_1",
          url: AGENT_TARGET.url,
          title: "Crawl budget",
          description: null,
          summary: "Sizing the crawl queue.",
          lastActivityAt: UPDATED.toISOString(),
          ownerMemberId: "member_1",
          messageCount: 8,
        }),
      );
    }),
  );

  it.effect("reads an agent chat's message count from its state row", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(AGENT_TARGET, {
        chat: { ...CHAT, state: { messageCount: 11 } },
      });

      expect(Exit.isSuccess(exit) && exit.value).toMatchObject({ messageCount: 11 });
    }),
  );

  it.effect("reads a call by its ids and names it by its title", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(CALL_TARGET, { call: { ...CALL, title: "Pricing review" } });

      expect(exit).toStrictEqual(
        Exit.succeed({
          provider: "reintersect",
          kind: "call",
          access: "full",
          identifier: "call_1",
          url: CALL_TARGET.url,
          title: "Pricing review",
          description: null,
          postId: "post_1",
          circleId: "circle_1",
        }),
      );
    }),
  );

  it.effect("names an untitled call by its conversation", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(CALL_TARGET, { call: CALL });

      expect(Exit.isSuccess(exit) && exit.value.title).toBe("Pricing");
    }),
  );

  it.effect("names a call outside the viewer's circles with the neutral label only", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(CALL_TARGET, { call: CALL, open: false });

      expect(exit).toStrictEqual(
        Exit.succeed({
          provider: "reintersect",
          kind: "call",
          access: "restricted",
          identifier: "call_1",
          url: CALL_TARGET.url,
          title: "Call",
          description: null,
        }),
      );
    }),
  );

  it.effect("answers a missing call as not found", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(CALL_TARGET, {});

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This call is gone" })),
      );
    }),
  );

  it.effect("answers a call whose link names another conversation as not found", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(
        { ...CALL_TARGET, postId: "post_2" } as ReintersectReferenceTarget,
        { call: CALL },
      );

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This call is gone" })),
      );
    }),
  );

  it.effect("answers a deleted agent chat as not found", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(AGENT_TARGET, { chat: null });

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This agent chat is gone" })),
      );
    }),
  );
});
