import type { PublicLinkShape } from "@reintersect/effect/types";
import type { SessionCtx } from "@reintersect/zero/helpers";
import { KeyValueStore } from "@effect/platform";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  CircleChatUnavailableError,
  PublicLinkNotShareableError,
} from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Composio } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import {
  PublicChatConversationPayloadSchema,
  PublicChatMessagePayloadSchema,
  PublicDecisionPayloadSchema,
} from "@reintersect/effect/types";
import { Cause, Effect, Equal, Exit, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  seedDecision,
} from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase, seedPost } from "#connect/viewTestFixtures";
import { publicLinkServerMutators } from "#mutations/server/publicLinks";
import {
  documentOf,
  paragraph,
  postMention,
  replyQuote,
  seedChatConversation,
  seedChatMessage,
  text,
} from "#publicLinks/snapshot/chatTestFixtures";

const flag = vi.hoisted(() => ({ enabled: true }));

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(flag.enabled) };
});

beforeEach(() => {
  flag.enabled = true;
});

const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  KeyValueStore.layerMemory,
  Layer.succeed(Composio, {} as unknown as Composio),
);

interface ShareOptions {
  readonly ctx: SessionCtx;
  readonly kind: "post" | "decision" | "chatMessage" | "chatConversation";
  readonly sourceId: string;
  readonly shape?: PublicLinkShape;
}

const share = ({ ctx, kind, sourceId, shape }: ShareOptions) => {
  const args = { id: createId(), kind, sourceId, includeReplies: false, shape, token: createId() };

  return runInServerTransaction(publicLinkServerMutators.create.effect({ args, ctx })).pipe(
    Effect.as(args),
  );
};

const readLink = Effect.fn("test.readLink")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.publicLink.findUnique({ where: { id }, include: { snapshot: true } });
});

const capturedProperties = Effect.fn("test.capturedProperties")(function* (event: string) {
  const posthog = yield* PosthogTest;

  return (yield* posthog.getCapturedEvents)
    .filter((captured) => captured.event === event)
    .map(({ properties }) => properties);
});

const revalidatedLinks = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return (yield* jobs.getScheduledJobs)
    .filter(({ jobId }) => jobId === "revalidate-public-links")
    .map(({ payload }) => payload);
});

const unavailableReason = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.match(exit, {
    onSuccess: () => Option.none(),
    onFailure: (cause) =>
      Cause.failureOption(cause).pipe(
        Option.filter(Schema.is(CircleChatUnavailableError)),
        Option.map(({ reason }) => reason),
      ),
  }).pipe(Option.getOrNull);

const notShareable = (
  exit: Exit.Exit<unknown, unknown>,
  reason: PublicLinkNotShareableError["reason"],
) => Equal.equals(exit, Exit.fail(new PublicLinkNotShareableError({ reason })));

const seedMessage = (postId?: string) =>
  seedChatMessage({
    teamId: ALL_HANDS_TEAM_ID,
    postId,
    authorId: BRUNO_MEMBER_ID,
    createdAt: minutesAfterBase(1),
    text: "Thursday works",
  });

describe("[zero.server] publicLinks for a chat message", () => {
  it.live(
    "freezes the message under a share token, captures the share and lets a circle member stop it",
    Effect.fn(
      function* () {
        const messageId = yield* seedMessage();

        const args = yield* share({ ctx: AUSTIN_CTX, kind: "chatMessage", sourceId: messageId });
        const link = yield* readLink(args.id);
        const payload = yield* Schema.decodeUnknown(PublicChatMessagePayloadSchema)(
          link?.snapshot?.payload,
        );
        const created = yield* capturedProperties("public_link_created");

        yield* runInServerTransaction(
          publicLinkServerMutators.stop.effect({ args: { id: args.id }, ctx: FABIA_CTX }),
        );

        expect(link).toMatchObject({
          kind: "chatMessage",
          shape: "whole",
          teamId: ALL_HANDS_TEAM_ID,
          messageId,
          postId: null,
          title: "Thursday works",
        });
        expect(link?.token).not.toBe(args.token);
        expect(link?.token).toMatch(SHARE_TOKEN);
        expect(link?.snapshot?.token).toBe(link?.token);
        expect(payload).toMatchObject({
          message: { id: messageId, author: { id: BRUNO_MEMBER_ID } },
          conversation: null,
        });
        expect(created).toEqual([
          expect.objectContaining({
            link_kind: "chatMessage",
            link_shape: "whole",
            target_link_id: args.id,
            target_source_id: messageId,
            include_replies: false,
          }),
        ]);
        expect(JSON.stringify(created)).not.toContain(link?.token);
        expect(yield* readLink(args.id)).toBeNull();
        expect(yield* revalidatedLinks).toEqual([
          { links: [{ kind: "chatMessage", token: link?.token }] },
        ]);
        expect(yield* capturedProperties("public_link_stopped")).toEqual([
          expect.objectContaining({
            link_kind: "chatMessage",
            link_shape: "whole",
            target_source_id: messageId,
            stopped_by: "sharer",
          }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] publicLinks for a chat conversation", () => {
  it.live(
    "freezes the whole conversation, then only its outcome once the link is updated to the outcome",
    Effect.fn(
      function* () {
        const postId = yield* seedChatConversation({
          teamId: ALL_HANDS_TEAM_ID,
          title: "Pricing page",
          createdAt: minutesAfterBase(0),
        });
        const messageId = yield* seedMessage(postId);

        const args = yield* share({
          ctx: AUSTIN_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "whole",
        });
        const whole = yield* readLink(args.id);
        const wholePayload = yield* Schema.decodeUnknown(PublicChatConversationPayloadSchema)(
          whole?.snapshot?.payload,
        );

        yield* runInServerTransaction(
          publicLinkServerMutators.rotate.effect({
            args: { id: args.id, includeReplies: false, shape: "outcome", token: createId() },
            ctx: BRUNO_CTX,
          }),
        );

        const outcome = yield* readLink(args.id);
        const outcomePayload = yield* Schema.decodeUnknown(PublicChatConversationPayloadSchema)(
          outcome?.snapshot?.payload,
        );

        expect(whole).toMatchObject({
          kind: "chatConversation",
          shape: "whole",
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          messageId: null,
          title: "Pricing page",
        });
        expect(whole?.token).toMatch(SHARE_TOKEN);
        expect(whole?.snapshot?.token).toBe(whole?.token);
        expect(wholePayload).toMatchObject({
          shape: "whole",
          card: { id: postId, title: "Pricing page", messageCount: 1 },
          items: [{ _tag: "message", id: messageId }],
        });
        expect(outcome).toMatchObject({ shape: "outcome", createdById: BRUNO_MEMBER_ID });
        expect(outcome?.token).toMatch(SHARE_TOKEN);
        expect(outcome?.token).not.toBe(whole?.token);
        expect(outcome?.snapshot?.token).toBe(outcome?.token);
        expect(outcomePayload).toMatchObject({ shape: "outcome", card: { id: postId } });
        expect(JSON.stringify(outcome?.snapshot?.payload)).not.toContain("Thursday works");
        expect(yield* revalidatedLinks).toEqual([
          { links: [{ kind: "chatConversation", token: whole?.token }] },
        ]);
        expect(yield* capturedProperties("public_link_created")).toEqual([
          expect.objectContaining({
            link_kind: "chatConversation",
            link_shape: "whole",
            target_source_id: postId,
          }),
        ]);
        expect(yield* capturedProperties("public_link_rotated")).toEqual([
          expect.objectContaining({
            link_kind: "chatConversation",
            link_shape: "outcome",
            target_link_id: args.id,
            target_source_id: postId,
          }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] the default shape of a conversation link", () => {
  it.live(
    "freezes only the outcome when no shape is named, and keeps it on an update that names none",
    Effect.fn(
      function* () {
        const postId = yield* seedChatConversation({
          teamId: ALL_HANDS_TEAM_ID,
          title: "Pricing page",
          createdAt: minutesAfterBase(0),
        });

        yield* seedMessage(postId);

        const args = yield* share({ ctx: AUSTIN_CTX, kind: "chatConversation", sourceId: postId });
        const created = yield* readLink(args.id);
        const createdPayload = yield* Schema.decodeUnknown(PublicChatConversationPayloadSchema)(
          created?.snapshot?.payload,
        );

        yield* runInServerTransaction(
          publicLinkServerMutators.rotate.effect({
            args: { id: args.id, includeReplies: true, token: createId() },
            ctx: BRUNO_CTX,
          }),
        );

        const updated = yield* readLink(args.id);
        const updatedPayload = yield* Schema.decodeUnknown(PublicChatConversationPayloadSchema)(
          updated?.snapshot?.payload,
        );

        expect(created).toMatchObject({ kind: "chatConversation", shape: "outcome" });
        expect(createdPayload.shape).toBe("outcome");
        expect(JSON.stringify(created?.snapshot?.payload)).not.toContain("Thursday works");
        expect(updated).toMatchObject({ shape: "outcome", includeReplies: false });
        expect(updatedPayload.shape).toBe("outcome");
        expect(yield* capturedProperties("public_link_created")).toEqual([
          expect.objectContaining({ link_kind: "chatConversation", link_shape: "outcome" }),
        ]);
        expect(yield* capturedProperties("public_link_rotated")).toEqual([
          expect.objectContaining({ link_kind: "chatConversation", link_shape: "outcome" }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] publicLinks for the Decision of a made conversation", () => {
  it.live(
    "freezes the Decision of a conversation Reintersect made from chat",
    Effect.fn(
      function* () {
        const postId = yield* seedChatConversation({
          teamId: ALL_HANDS_TEAM_ID,
          title: "Pricing page",
          createdAt: minutesAfterBase(0),
        });

        yield* seedMessage(postId);

        const decisionId = yield* seedDecision({ postId, titleText: "Ship on Thursday" });
        const args = yield* share({ ctx: AUSTIN_CTX, kind: "decision", sourceId: postId });
        const link = yield* readLink(args.id);

        expect(link).toMatchObject({ kind: "decision", postId, decisionId, shape: "whole" });
        expect(link?.token).toMatch(SHARE_TOKEN);
        expect(link?.snapshot?.token).toBe(link?.token);
        expect(
          yield* Schema.decodeUnknown(PublicDecisionPayloadSchema)(link?.snapshot?.payload),
        ).toMatchObject({
          decision: { id: decisionId, title: "Ship on Thursday" },
          post: { title: "Pricing page", author: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" } },
        });
        expect(yield* capturedProperties("public_link_created")).toEqual([
          expect.objectContaining({
            link_kind: "decision",
            link_shape: "whole",
            target_source_id: postId,
          }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] publicLinks for a conversation with nothing to show", () => {
  it.live(
    "refuses an outcome link when every message is internal and leaves no link behind",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedChatConversation({
          teamId: ALL_HANDS_TEAM_ID,
          title: "Legal review",
          createdAt: minutesAfterBase(0),
        });

        yield* seedChatMessage({
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(1),
          text: "Counsel wants the clause gone",
          internal: true,
        });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: { agreedStatement: "Drop the clause.", agreedAt: minutesAfterBase(1) },
        });

        const exit = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "outcome",
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            exit,
            Exit.fail(new PublicLinkNotShareableError({ reason: "no_conversation" })),
          ),
        ).toBe(true);
        expect(yield* db.publicLink.count({ where: { postId } })).toBe(0);
        expect(yield* capturedProperties("public_link_created")).toEqual([]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] chat public links while circle chat is off", () => {
  it.live(
    "refuses a chat message and a chat conversation, leaves no link behind and still shares a post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedChatConversation({
          teamId: ALL_HANDS_TEAM_ID,
          title: "Pricing page",
          createdAt: minutesAfterBase(0),
        });
        const messageId = yield* seedMessage(postId);

        flag.enabled = false;

        const message = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatMessage",
          sourceId: messageId,
        }).pipe(Effect.exit);
        const conversation = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "outcome",
        }).pipe(Effect.exit);
        const post = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        expect(unavailableReason(message)).toBe("disabled");
        expect(unavailableReason(conversation)).toBe("disabled");
        expect(
          yield* db.publicLink.count({
            where: { kind: { in: ["chatMessage", "chatConversation"] } },
          }),
        ).toBe(0);
        expect(yield* readLink(post.id)).toMatchObject({ kind: "post", shape: "whole" });
        expect(yield* capturedProperties("public_link_created")).toEqual([
          expect.objectContaining({ link_kind: "post", link_shape: "whole" }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] the title of a chat message link", () => {
  it.live(
    "titles the link from the message's public words, never a private quote or mention",
    Effect.fn(
      function* () {
        const privateCircleId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
        const privatePost = yield* seedPost({
          teamId: privateCircleId,
          authorId: BRUNO_MEMBER_ID,
          title: "Acquisition shortlist",
          createdAt: minutesAfterBase(0),
        });
        const privateMessage = yield* seedChatMessage({
          teamId: privateCircleId,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(1),
          text: "Salary bands for 2027",
        });
        const messageId = yield* seedChatMessage({
          teamId: ALL_HANDS_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(2),
          text: "Agreed",
          content: documentOf(
            replyQuote(privateMessage, "Salary bands for 2027"),
            paragraph(text("Agreed. See "), postMention(privatePost.id, "Acquisition shortlist")),
          ),
        });

        const args = yield* share({ ctx: BRUNO_CTX, kind: "chatMessage", sourceId: messageId });
        const link = yield* readLink(args.id);

        expect(link?.title).toBe("Agreed. See a conversation");
        expect(link?.title).not.toContain("Salary bands");
        expect(link?.title).not.toContain("Acquisition");
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] post links in a circle that has become chat", () => {
  it.live(
    "refuses a post link where the chat surface is on and still shares one in a posts circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const refused = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        }).pipe(Effect.exit);

        expect(notShareable(refused, "chat_circle")).toBe(true);
        expect(
          yield* db.publicLink.count({ where: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID } }),
        ).toBe(0);

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const shared = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        expect(yield* readLink(shared.id)).toMatchObject({ kind: "post", shape: "whole" });
        expect(yield* capturedProperties("public_link_created")).toEqual([
          expect.objectContaining({ link_kind: "post" }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] who can widen a conversation link", () => {
  it.live(
    "refuses a member updating someone else's whole link and lets them switch it to the outcome",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedChatConversation({
          teamId: ALL_HANDS_TEAM_ID,
          title: "Pricing page",
          createdAt: minutesAfterBase(0),
        });

        yield* seedMessage(postId);
        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
          data: { role: "member" },
        });

        const args = yield* share({
          ctx: BRUNO_CTX,
          kind: "chatConversation",
          sourceId: postId,
          shape: "whole",
        });
        const whole = yield* readLink(args.id);
        const rotate = (shape?: PublicLinkShape) =>
          runInServerTransaction(
            publicLinkServerMutators.rotate.effect({
              args: { id: args.id, includeReplies: false, shape, token: createId() },
              ctx: AUSTIN_CTX,
            }),
          );

        expect(notShareable(yield* rotate().pipe(Effect.exit), "not_owner")).toBe(true);
        expect(notShareable(yield* rotate("whole").pipe(Effect.exit), "not_owner")).toBe(true);
        expect(yield* readLink(args.id)).toMatchObject({
          token: whole?.token,
          shape: "whole",
          createdById: BRUNO_MEMBER_ID,
        });

        yield* rotate("outcome");

        expect(yield* readLink(args.id)).toMatchObject({
          shape: "outcome",
          createdById: AUSTIN_MEMBER_ID,
        });
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
