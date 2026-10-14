import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect, Order, pipe, Schema } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

interface SendOptions {
  readonly ctx: typeof BRUNO_CTX;
  readonly teamId: string;
  readonly createdAt: number;
  readonly postId?: string;
}

const send = Effect.fn("test.send")(function* ({ ctx, teamId, createdAt, postId }: SendOptions) {
  const id = createId();
  const eventId = createUlid(createdAt);

  yield* runMutator(circleChatClientMutators.send, {
    args: { teamId, id, eventId, createdAt, content: validParagraphContent, postId },
    ctx,
  });

  return { id, eventId };
});

const startConversation = Effect.fn("test.startConversation")(function* (messageId: string) {
  const postId = createId();

  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: FABIA_CTX,
  });

  return postId;
});

interface NotificationRow {
  readonly notificationType: string;
  readonly deleteKeys: ReadonlyArray<string>;
  readonly readKeys: ReadonlyArray<string>;
}

const notifyBruno = Effect.fn("test.notifyBruno")(function* ({
  notificationType,
  deleteKeys,
  readKeys,
}: NotificationRow) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.notification.create({
    data: {
      id,
      body: "Unread",
      data: {},
      memberId: BRUNO_MEMBER_ID,
      notificationType,
      deleteKeys: [...deleteKeys],
      readKeys: [...readKeys],
    },
  });

  return id;
});

const aboutMessage = (notificationType: string, teamId: string, messageId: string) => ({
  notificationType,
  deleteKeys: [NotificationKeys.team(teamId), NotificationKeys.reply(messageId)],
  readKeys: [NotificationKeys.chatMessage(messageId)],
});

const aboutConversation = (notificationType: string, postId: string) => ({
  notificationType,
  deleteKeys: [NotificationKeys.team(ALL_HANDS_TEAM_ID), NotificationKeys.post(postId)],
  readKeys: [NotificationKeys.post(postId)],
});

const loopDigest = (teamId: string) => ({
  notificationType: "conversation-loop-changes",
  deleteKeys: [NotificationKeys.team(teamId)],
  readKeys: [NotificationKeys.team(teamId)],
});

const isRead = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.notification
      .findUniqueOrThrow({ where: { id }, select: { isRead: true } })
      .pipe(Effect.map((row) => row.isRead)),
  );

const markRead = (entryId: string) =>
  runMutator(circleChatServerMutators.markRead, {
    args: { teamId: ALL_HANDS_TEAM_ID, entryId },
    ctx: BRUNO_CTX,
  });

const DismissalPayloadSchema = Schema.Struct({ ids: Schema.Array(Schema.String) });

const dismissedIds = Effect.gen(function* () {
  const backgroundJobs = yield* BackgroundJobsTest;

  const jobs = yield* backgroundJobs.getScheduledJobs;

  return pipe(
    jobs,
    Array.filter(({ jobId }) => jobId === "queue-push-notification-dismissals"),
    Array.flatMap(({ payload }) => Schema.decodeUnknownSync(DismissalPayloadSchema)(payload).ids),
    Array.sort(Order.string),
  );
});

const flagUnread = Effect.fn("test.flagUnread")(function* (postId: string, unread: boolean) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostSubscriber.upsert({
    where: { postId_teamMemberId: { postId, teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID } },
    create: {
      id: createId(),
      postId,
      teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
      hasUnreadActivity: unread,
    },
    update: { hasUnreadActivity: unread },
  });
});

describe("[zero.server] circleChat.markRead notifications", () => {
  it.effect(
    "reads mentions and inline replies at or before the watermark, and leaves later ones",
    Effect.fn(
      function* () {
        const base = Date.now();
        const first = yield* send({ ctx: FABIA_CTX, teamId: ALL_HANDS_TEAM_ID, createdAt: base });
        const second = yield* send({
          ctx: FABIA_CTX,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: base + 1000,
        });
        const third = yield* send({
          ctx: FABIA_CTX,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: base + 2000,
        });
        const mention = yield* notifyBruno(
          aboutMessage("person-mentioned-in-comment", ALL_HANDS_TEAM_ID, first.id),
        );
        const reply = yield* notifyBruno(
          aboutMessage("chat-inline-reply", ALL_HANDS_TEAM_ID, second.id),
        );
        const later = yield* notifyBruno(
          aboutMessage("person-mentioned-in-comment", ALL_HANDS_TEAM_ID, third.id),
        );

        yield* markRead(second.eventId);

        expect(yield* isRead(mention)).toBe(true);
        expect(yield* isRead(reply)).toBe(true);
        expect(yield* isRead(later)).toBe(false);
        expect(yield* dismissedIds).toStrictEqual(Array.sort([mention, reply], Order.string));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves another circle's notifications alone",
    Effect.fn(
      function* () {
        const base = Date.now();
        const elsewhere = yield* send({ ctx: BRUNO_CTX, teamId: FRENS_TEAM_ID, createdAt: base });
        const here = yield* send({
          ctx: FABIA_CTX,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: base + 1000,
        });
        const mention = yield* notifyBruno(
          aboutMessage("person-mentioned-in-comment", FRENS_TEAM_ID, elsewhere.id),
        );
        const digest = yield* notifyBruno(loopDigest(FRENS_TEAM_ID));

        yield* markRead(here.eventId);

        expect(yield* isRead(mention)).toBe(false);
        expect(yield* isRead(digest)).toBe(false);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reads the loop digest only once the chat is read to its latest entry",
    Effect.fn(
      function* () {
        const base = Date.now();
        const first = yield* send({ ctx: FABIA_CTX, teamId: ALL_HANDS_TEAM_ID, createdAt: base });
        const latest = yield* send({
          ctx: FABIA_CTX,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: base + 1000,
        });
        const digest = yield* notifyBruno(loopDigest(ALL_HANDS_TEAM_ID));

        yield* markRead(first.eventId);

        expect(yield* isRead(digest)).toBe(false);

        yield* markRead(latest.eventId);

        expect(yield* isRead(digest)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reads a conversation's burst and waiting-on-you only once the whole conversation is read",
    Effect.fn(
      function* () {
        const base = Date.now();
        const evidence = yield* send({
          ctx: FABIA_CTX,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: base,
        });
        const postId = yield* startConversation(evidence.id);
        const followUp = yield* send({
          ctx: FABIA_CTX,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: base + 1000,
          postId,
        });
        const burst = yield* notifyBruno(aboutConversation("new-post-activity", postId));
        const waiting = yield* notifyBruno({
          ...aboutConversation("conversation-waiting-on-you", postId),
          deleteKeys: [
            NotificationKeys.team(ALL_HANDS_TEAM_ID),
            NotificationKeys.post(postId),
            NotificationKeys.reply(evidence.id),
          ],
        });

        yield* flagUnread(postId, true);
        yield* markRead(evidence.eventId);

        expect(yield* isRead(burst)).toBe(false);
        expect(yield* isRead(waiting)).toBe(false);

        yield* markRead(followUp.eventId);

        expect(yield* isRead(burst)).toBe(true);
        expect(yield* isRead(waiting)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "does no notification work when the watermark does not advance",
    Effect.fn(
      function* () {
        const message = yield* send({
          ctx: FABIA_CTX,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: Date.now(),
        });

        yield* markRead(message.eventId);

        const straggler = yield* notifyBruno(
          aboutMessage("person-mentioned-in-comment", ALL_HANDS_TEAM_ID, message.id),
        );

        yield* markRead(message.eventId);

        expect(yield* isRead(straggler)).toBe(false);
        expect(yield* dismissedIds).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps conversations read when someone moves a message the reader already read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const base = Date.now();
        const moved = yield* send({ ctx: FABIA_CTX, teamId: ALL_HANDS_TEAM_ID, createdAt: base });
        const from = yield* startConversation(moved.id);
        const anchor = yield* send({
          ctx: FABIA_CTX,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: base + 1000,
        });
        const to = yield* startConversation(anchor.id);

        yield* flagUnread(from, false);
        yield* flagUnread(to, false);
        yield* markRead(anchor.eventId);
        yield* runMutator(circleChatServerMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [moved.id],
            toPostId: to,
            correctionId: createId(),
          },
          ctx: FABIA_CTX,
        });

        expect(
          yield* db.teamMessageBoardPostSubscriber.count({
            where: {
              postId: { in: [from, to] },
              teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
              hasUnreadActivity: true,
            },
          }),
        ).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
