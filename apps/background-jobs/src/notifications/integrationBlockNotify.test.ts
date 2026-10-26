import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  DECISION_DEMO_PUSHBACK_REPLY_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { getChatMessagePermalink } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { WebPushTestLayer } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { createAllDbsLayer, seedIntegrationBlock, seedPost } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { integrationBlockSignals } from "#activity/signals/apps";
import { IntegrationBlockNotifyNotification } from "#notifications/integrationBlockNotify";

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.succeed(RedisClientService, {} as never),
  WebPushTestLayer,
);

type SeedOptions = Parameters<typeof seedIntegrationBlock>[0];

const seedNotifyingBlock = Effect.fn("test.seedNotifyingBlock")(function* (
  options: SeedOptions,
  scopes: ReadonlyArray<string> = ["notifications:write"],
) {
  const db = yield* PrismaService;

  const blockId = yield* seedIntegrationBlock(options);
  const { installId } = yield* db.integrationBlock.findUniqueOrThrow({
    where: { id: blockId },
    select: { installId: true },
  });

  yield* db.appInstall.update({ where: { id: installId }, data: { scopes: [...scopes] } });

  return blockId;
});

const recipients = (blockId: string, memberId: string) =>
  IntegrationBlockNotifyNotification.membersToNotify(
    { blockId, memberId, text: "Deploy approved", notifyId: "notify_1" },
    {},
  );

const deliver = (blockId: string, memberId: string) =>
  IntegrationBlockNotifyNotification.run(
    { blockId, memberId, text: "  Deploy approved ", notifyId: `notify-${blockId}` },
    { deferDelivery: true },
  );

const storedFor = (blockId: string, memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* deliver(blockId, memberId);

    return yield* db.notification.findMany({
      where: { memberId, notificationType: "integration-block-notify" },
      select: {
        subject: true,
        body: true,
        tags: true,
        deleteKeys: true,
        readKeys: true,
        data: true,
        redirectUrl: true,
      },
    });
  });

const directMessage = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.memberChatMessage.create({
    data: {
      content: { type: "doc", content: [] },
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
    },
    select: { id: true },
  });
});

const chatMessage = (postId: string | null) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const message = yield* db.teamMessageBoardPostComment.create({
      data: {
        teamId: BRUNO_TEAM_ID,
        postId,
        filing: postId === null ? "pending" : "explicit",
        authorId: BRUNO_MEMBER_ID,
        content: { type: "doc", content: [] },
      },
      select: { id: true, team: { select: { slug: true } } },
    });

    yield* db.circleStreamEntry.create({
      data: { id: createId(), teamId: BRUNO_TEAM_ID, kind: "message", messageId: message.id },
    });

    return {
      id: message.id,
      permalink: getChatMessagePermalink({
        origin: appUrl,
        teamSlug: message.team?.slug ?? "",
        messageId: message.id,
      }),
    };
  });

describe("integration-block-notify recipients", () => {
  it.effect("reaches circle members of a block's post, not outsiders or muted members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
      const blockId = yield* seedNotifyingBlock({ postId, teamId: BRUNO_TEAM_ID });

      expect(yield* recipients(blockId, BRUNO_MEMBER_ID)).toEqual([BRUNO_MEMBER_ID]);
      expect(yield* recipients(blockId, FABIA_MEMBER_ID)).toEqual([]);

      yield* db.teamMember.updateMany({
        where: { teamId: BRUNO_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        data: { notificationsMutedAt: new Date("2026-01-01T00:00:00.000Z") },
      });

      expect(yield* recipients(blockId, BRUNO_MEMBER_ID)).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("drops removed blocks, pending blocks and installs without notifications:write", () =>
    Effect.gen(function* () {
      const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
      const removed = yield* seedNotifyingBlock({
        postId,
        teamId: BRUNO_TEAM_ID,
        removedAt: new Date(),
      });
      const pending = yield* seedNotifyingBlock({ teamId: BRUNO_TEAM_ID });
      const unscoped = yield* seedNotifyingBlock({ postId, teamId: BRUNO_TEAM_ID }, []);

      expect(yield* recipients(removed, BRUNO_MEMBER_ID)).toEqual([]);
      expect(yield* recipients(pending, BRUNO_MEMBER_ID)).toEqual([]);
      expect(yield* recipients(unscoped, BRUNO_MEMBER_ID)).toEqual([]);
      expect(yield* storedFor(pending, BRUNO_MEMBER_ID)).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("reaches only direct message participants who have not muted the sender", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const message = yield* directMessage;
      const blockId = yield* seedNotifyingBlock({ messageId: message.id });

      expect(yield* recipients(blockId, FABIA_MEMBER_ID)).toEqual([FABIA_MEMBER_ID]);
      expect(yield* recipients(blockId, BRUNO_MEMBER_ID)).toEqual([BRUNO_MEMBER_ID]);

      yield* db.memberChatConversation.create({
        data: {
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          notificationsMutedAt: new Date(),
        },
      });

      expect(yield* recipients(blockId, FABIA_MEMBER_ID)).toEqual([]);
      expect(yield* recipients(blockId, BRUNO_MEMBER_ID)).toEqual([BRUNO_MEMBER_ID]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("integration-block-notify in circle chat", () => {
  it.effect("reaches circle members of a block in an unfiled chat message", () =>
    Effect.gen(function* () {
      const message = yield* chatMessage(null);
      const blockId = yield* seedNotifyingBlock({ teamId: BRUNO_TEAM_ID, commentId: message.id });

      expect(yield* recipients(blockId, BRUNO_MEMBER_ID)).toEqual([BRUNO_MEMBER_ID]);
      expect(yield* recipients(blockId, FABIA_MEMBER_ID)).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("links a block in an unfiled chat message to the message", () =>
    Effect.gen(function* () {
      const message = yield* chatMessage(null);
      const blockId = yield* seedNotifyingBlock({ teamId: BRUNO_TEAM_ID, commentId: message.id });

      const [content] = yield* storedFor(blockId, BRUNO_MEMBER_ID);

      expect(content).toMatchObject({
        redirectUrl: message.permalink,
        tags: ["circles", "chat", "apps"],
        deleteKeys: [`team::${BRUNO_TEAM_ID}`, `reply::${message.id}`],
        readKeys: [`chatMessage::${message.id}`],
        data: { circleId: BRUNO_TEAM_ID, postId: null, messageId: message.id },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("links a block in a filed chat message to the message, not the reply", () =>
    Effect.gen(function* () {
      const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
      const message = yield* chatMessage(postId);
      const blockId = yield* seedNotifyingBlock({
        teamId: BRUNO_TEAM_ID,
        postId,
        commentId: message.id,
      });

      const [content] = yield* storedFor(blockId, BRUNO_MEMBER_ID);

      expect(content).toMatchObject({
        redirectUrl: message.permalink,
        readKeys: [`chatMessage::${message.id}`, `post::${postId}`],
        data: { circleId: BRUNO_TEAM_ID, postId, messageId: message.id },
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("integration-block-notify content", () => {
  it.effect("names the app and links to the conversation holding the block", () =>
    Effect.gen(function* () {
      const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
      const blockId = yield* seedNotifyingBlock({ postId, teamId: BRUNO_TEAM_ID });

      yield* deliver(blockId, BRUNO_MEMBER_ID);

      const [content, ...duplicates] = yield* storedFor(blockId, BRUNO_MEMBER_ID);

      expect(duplicates).toEqual([]);
      expect(content).toMatchObject({
        subject: "Deploy board · Deploy",
        body: "Deploy approved",
        tags: ["circles", "posts", "apps"],
        deleteKeys: [`team::${BRUNO_TEAM_ID}`, `post::${postId}`],
        readKeys: [`post::${postId}`],
        data: {
          workflow: "integration-block-notify",
          blockId,
          appName: "Deploy board",
          appIconAssetId: null,
          circleId: BRUNO_TEAM_ID,
          postId,
        },
      });
      expect(content?.redirectUrl).toContain(postId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("anchors replies and direct messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: DECISION_DEMO_PUSHBACK_REPLY_ID },
        select: { post: { select: { id: true, teamId: true } } },
      });
      const post = yield* Option.fromNullable(reply.post);
      const replyBlock = yield* seedNotifyingBlock({
        postId: post.id,
        commentId: DECISION_DEMO_PUSHBACK_REPLY_ID,
        teamId: post.teamId,
      });
      const message = yield* directMessage;
      const messageBlock = yield* seedNotifyingBlock({ messageId: message.id });

      const [replyContent] = yield* storedFor(replyBlock, BRUNO_MEMBER_ID);
      const [messageContent] = yield* storedFor(messageBlock, FABIA_MEMBER_ID);

      expect(replyContent?.redirectUrl).toContain(DECISION_DEMO_PUSHBACK_REPLY_ID);
      expect(replyContent?.deleteKeys).toContain(`reply::${DECISION_DEMO_PUSHBACK_REPLY_ID}`);
      expect(messageContent).toMatchObject({
        tags: ["messages", "apps"],
        deleteKeys: [],
        readKeys: [`conversation::${BRUNO_MEMBER_ID}`],
        data: { messageId: message.id, partnerMemberId: BRUNO_MEMBER_ID },
      });
      expect(messageContent?.redirectUrl).toContain(BRUNO_MEMBER_ID);
      expect(messageContent?.redirectUrl).toContain(message.id);
    }).pipe(Effect.provide(TestLayer)),
  );
});

const seedNotifyingInstall = Effect.fn("test.seedNotifyingInstall")(function* (
  scopes: ReadonlyArray<string> = ["notifications:write"],
) {
  const db = yield* PrismaService;

  const blockId = yield* seedNotifyingBlock({ teamId: BRUNO_TEAM_ID }, scopes);
  const { installId } = yield* db.integrationBlock.findUniqueOrThrow({
    where: { id: blockId },
    select: { installId: true },
  });

  return installId;
});

const standalone = (installId: string, memberId: string) => ({
  installId,
  memberId,
  text: "  Your deploy finished ",
  link: "https://deploys.example.com/acme/dpl_1",
  notifyId: `notify-${installId}-${memberId}`,
});

describe("standalone app notifications", () => {
  it.effect("reach an active workspace member when the install can notify", () =>
    Effect.gen(function* () {
      const installId = yield* seedNotifyingInstall();
      const unscoped = yield* seedNotifyingInstall([]);

      const recipientsFor = (install: string, memberId: string) =>
        IntegrationBlockNotifyNotification.membersToNotify(standalone(install, memberId), {});

      expect(yield* recipientsFor(installId, FABIA_MEMBER_ID)).toEqual([FABIA_MEMBER_ID]);
      expect(yield* recipientsFor(installId, "member-elsewhere")).toEqual([]);
      expect(yield* recipientsFor(unscoped, FABIA_MEMBER_ID)).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("names the app, opens the external link and dedupes on the notify id", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const installId = yield* seedNotifyingInstall();
      const payload = standalone(installId, FABIA_MEMBER_ID);

      yield* IntegrationBlockNotifyNotification.run(payload, { deferDelivery: true });
      yield* IntegrationBlockNotifyNotification.run(payload, { deferDelivery: true });

      const stored = yield* db.notification.findMany({
        where: { memberId: FABIA_MEMBER_ID, notificationType: "integration-block-notify" },
        select: { subject: true, body: true, tags: true, redirectUrl: true, data: true },
      });

      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({
        subject: "Deploy board",
        body: "Your deploy finished",
        tags: ["apps"],
        redirectUrl: "https://deploys.example.com/acme/dpl_1",
        data: {
          workflow: "integration-block-notify",
          appName: "Deploy board",
          link: "https://deploys.example.com/acme/dpl_1",
        },
      });
      expect(stored[0]?.data).not.toHaveProperty("blockId");
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("integration-block-notify Activity signal", () => {
  it.effect("records an app notice on the block's conversation keyed by each notification", () =>
    Effect.gen(function* () {
      const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
      const blockId = yield* seedNotifyingBlock({ postId, teamId: BRUNO_TEAM_ID });

      const signalsFor = (notifyId: string) =>
        integrationBlockSignals({
          payload: { blockId, notifyId },
          context: {},
          memberIds: [BRUNO_MEMBER_ID],
        });
      const signals = yield* signalsFor("notify_1");
      const later = yield* signalsFor("notify_2");

      expect(later[0]?.occurrenceKey).toBe(`block:${blockId}:notify_2`);
      expect(signals).toMatchObject([
        {
          kind: "integration-block-notify",
          subject: { kind: "conversation", id: postId },
          occurrenceKey: `block:${blockId}:notify_1`,
          audience: [{ memberId: BRUNO_MEMBER_ID, reason: "appActivity", tier: "worthKnowing" }],
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
