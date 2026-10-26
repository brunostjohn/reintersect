import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { activitySubjectKey, NotificationKeys } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, migratedActivityFields, runMutator } from "#__test__/index";
import {
  circleChatClientMutators,
  notificationsClientMutators,
  postClientMutators,
} from "#mutations/index";

const AT = new Date("2026-10-11T09:00:00Z");

const MOVED: ActivityReasonEntry = {
  reason: "movedFromDm",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT.getTime(),
  sourceKey: "n-moved",
  target: "moved-message-1",
  verb: null,
};

const WAITING: ActivityReasonEntry = {
  reason: "waitingOnYou",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT.getTime() + 1000,
  sourceKey: "n-waiting",
  target: null,
  verb: "answer",
};

const IN_CONVERSATION: ActivityReasonEntry = {
  reason: "inConversation",
  tier: "worthKnowing",
  actorId: FABIA_MEMBER_ID,
  at: AT.getTime(),
  sourceKey: "n-activity",
  target: null,
  verb: null,
};

interface SeedItemOptions {
  readonly postId: string;
  readonly reasons: Array.NonEmptyReadonlyArray<ActivityReasonEntry>;
}

const seedItem = Effect.fn("test.seedItem")(function* ({ postId, reasons }: SeedItemOptions) {
  const db = yield* PrismaService;

  const lead = Array.lastNonEmpty(reasons);

  yield* db.activityItem.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      subjectKey: activitySubjectKey("conversation", postId),
      subjectKind: "conversation",
      subjectId: postId,
      tier: lead.tier,
      reason: lead.reason,
      reasonActorId: lead.actorId,
      reasonAt: new Date(lead.at),
      reasons: [...reasons],
      sourceKeys: Array.map(reasons, ({ sourceKey }) => sourceKey),
      primaryVerb: lead.verb,
      lastEventAt: new Date(lead.at),
      ...migratedActivityFields({ subject: { kind: "conversation", id: postId }, reasons }),
    },
  });
});

const itemOn = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: {
          memberId: BRUNO_MEMBER_ID,
          subjectKey: activitySubjectKey("conversation", postId),
        },
      },
      select: { state: true, tier: true, reason: true, hasOpenRequest: true },
    }),
  );

const readConversation = (postId: string) =>
  runMutator(notificationsClientMutators.markReadByReadKey, {
    args: { readKey: NotificationKeys.post(postId) },
    ctx: BRUNO_CTX,
  });

describe("[zero.client] notifications.markReadByReadKey on a conversation", () => {
  it.effect(
    "settles a conversation moved from a DM and reads it once the person opens it",
    Effect.fn(
      function* () {
        yield* seedItem({ postId: "post-moved", reasons: [MOVED] });
        yield* seedItem({ postId: "post-elsewhere", reasons: [MOVED] });

        yield* readConversation("post-moved");

        expect(yield* itemOn("post-moved")).toMatchObject({ state: "seen", hasOpenRequest: false });
        expect(yield* itemOn("post-elsewhere")).toMatchObject({
          state: "new",
          reason: "movedFromDm",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "reads the conversation and keeps every other request on it",
    Effect.fn(
      function* () {
        yield* seedItem({ postId: "post-waiting", reasons: [WAITING] });
        yield* seedItem({ postId: "post-both", reasons: [MOVED, WAITING] });
        yield* seedItem({ postId: "post-quiet", reasons: [IN_CONVERSATION] });

        yield* readConversation("post-waiting");
        yield* readConversation("post-both");
        yield* readConversation("post-quiet");

        expect(yield* itemOn("post-waiting")).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "waitingOnYou",
          hasOpenRequest: true,
        });
        expect(yield* itemOn("post-both")).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "waitingOnYou",
          hasOpenRequest: true,
        });
        expect(yield* itemOn("post-quiet")).toStrictEqual({
          state: "seen",
          tier: "worthKnowing",
          reason: "inConversation",
          hasOpenRequest: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a conversation the person marked done before the cutover out of Activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const doneAt = new Date(AT.getTime() + 60_000);

        yield* db.activityItem.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            subjectKey: activitySubjectKey("conversation", "post-done"),
            subjectKind: "conversation",
            subjectId: "post-done",
            tier: IN_CONVERSATION.tier,
            reason: IN_CONVERSATION.reason,
            reasonActorId: IN_CONVERSATION.actorId,
            reasonAt: AT,
            reasons: [IN_CONVERSATION],
            sourceKeys: [IN_CONVERSATION.sourceKey],
            lastEventAt: AT,
            state: "done",
            doneAt,
            deletedAt: doneAt,
            readAt: doneAt,
            unread: false,
          },
        });

        yield* readConversation("post-done");

        expect(
          yield* db.activityItem.findUniqueOrThrow({
            where: {
              memberId_subjectKey: {
                memberId: BRUNO_MEMBER_ID,
                subjectKey: activitySubjectKey("conversation", "post-done"),
              },
            },
            select: { state: true, deletedAt: true, unread: true },
          }),
        ).toStrictEqual({ state: "done", deletedAt: doneAt, unread: false });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "does nothing for a key that isn't a conversation",
    Effect.fn(
      function* () {
        yield* seedItem({ postId: "team-1", reasons: [MOVED] });

        yield* runMutator(notificationsClientMutators.markReadByReadKey, {
          args: { readKey: NotificationKeys.team("team-1") },
          ctx: BRUNO_CTX,
        });

        expect(yield* itemOn("team-1")).toMatchObject({ state: "new", reason: "movedFromDm" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

const createConversation = Effect.fn("test.createConversation")(function* () {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const replyAt = Effect.fn("test.replyAt")(function* (postId: string, createdAt: number) {
  const eventId = createUlid(createdAt);

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id: createId(),
      eventId,
      createdAt,
      content: textDocument("Shall we ship on Friday?"),
      postId,
      postSubscriberId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  return eventId;
});

const flagUnread = Effect.fn("test.flagUnread")(function* (postId: string, teamMemberId: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostSubscriber.upsert({
    where: { postId_teamMemberId: { postId, teamMemberId } },
    create: { id: createId(), postId, teamMemberId, hasUnreadActivity: true },
    update: { hasUnreadActivity: true },
  });
});

const readStateOf = (postId: string, teamMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
      where: { postId_teamMemberId: { postId, teamMemberId } },
      select: { hasUnreadActivity: true, lastSeenActivityId: true },
    }),
  );

describe("[zero.client] notifications.markReadByReadKey on a chat circle conversation", () => {
  it.effect(
    "leaves a conversation opened in the pane as reading it in the stream leaves one",
    Effect.fn(
      function* () {
        const now = Date.now();
        const inStream = yield* createConversation();
        const inPane = yield* createConversation();
        const streamReply = yield* replyAt(inStream, now + 60_000);
        const paneReply = yield* replyAt(inPane, now + 120_000);

        yield* flagUnread(inStream, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* flagUnread(inPane, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* runMutator(circleChatClientMutators.markRead, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: streamReply },
          ctx: BRUNO_CTX,
        });

        expect(yield* readStateOf(inPane, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: true,
        });

        yield* readConversation(inPane);

        expect(yield* readStateOf(inStream, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toStrictEqual({
          hasUnreadActivity: false,
          lastSeenActivityId: streamReply,
        });
        expect(yield* readStateOf(inPane, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toStrictEqual({
          hasUnreadActivity: false,
          lastSeenActivityId: paneReply,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "touches only the reader's own row, and only for a conversation key",
    Effect.fn(
      function* () {
        const postId = yield* createConversation();

        yield* replyAt(postId, Date.now() + 60_000);
        yield* flagUnread(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* flagUnread(postId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);
        yield* runMutator(notificationsClientMutators.markReadByReadKey, {
          args: { readKey: NotificationKeys.team(ALL_HANDS_TEAM_ID) },
          ctx: BRUNO_CTX,
        });

        expect(yield* readStateOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: true,
        });

        yield* readConversation(postId);

        expect(yield* readStateOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: false,
        });
        expect(yield* readStateOf(postId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "reads the row under the conversation's own circle, not one left behind in an earlier circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const earlier = yield* db.teamMember.findFirstOrThrow({
          where: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          select: { id: true },
        });

        yield* replyAt(postId, Date.now() + 60_000);
        yield* flagUnread(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* flagUnread(postId, earlier.id);
        yield* readConversation(postId);

        expect(yield* readStateOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: false,
        });
        expect(yield* readStateOf(postId, earlier.id)).toMatchObject({ hasUnreadActivity: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves the flag alone in a circle that is set to conversations only",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();

        yield* replyAt(postId, Date.now() + 60_000);
        yield* flagUnread(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });
        yield* readConversation(postId);

        expect(yield* readStateOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toMatchObject({
          hasUnreadActivity: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
