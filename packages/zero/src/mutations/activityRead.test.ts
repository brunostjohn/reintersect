import type { ActivityReasonEntry, ActivitySubjectKind } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { activitySubjectKey, dmStreamKey } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  migratedActivityFields,
  runMutator,
} from "#__test__/index";
import {
  circleChatClientMutators,
  messageClientMutators,
  postClientMutators,
} from "#mutations/index";

const AT = Date.UTC(2026, 9, 13, 9);

const entry = (reason: ActivityReasonEntry["reason"], target: string | null) =>
  ({
    reason,
    tier: reason === "inConversation" ? "worthKnowing" : "needsYou",
    actorId: FABIA_MEMBER_ID,
    at: AT,
    sourceKey: `n-${reason}-${target ?? "none"}`,
    target,
    verb: null,
  }) satisfies ActivityReasonEntry;

interface SeedItemOptions {
  readonly subjectKind: ActivitySubjectKind;
  readonly subjectId: string;
  readonly circleId: string | null;
  readonly reasons: Array.NonEmptyReadonlyArray<ActivityReasonEntry>;
}

const seedItem = Effect.fn("test.seedItem")(function* ({
  subjectKind,
  subjectId,
  circleId,
  reasons,
}: SeedItemOptions) {
  const db = yield* PrismaService;

  const lead = Array.headNonEmpty(reasons);

  yield* db.activityItem.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      subjectKey: activitySubjectKey(subjectKind, subjectId),
      subjectKind,
      subjectId,
      circleId,
      tier: lead.tier,
      reason: lead.reason,
      reasonActorId: lead.actorId,
      reasonAt: new Date(lead.at),
      reasons: [...reasons],
      sourceKeys: Array.map(reasons, ({ sourceKey }) => sourceKey),
      primaryVerb: lead.verb,
      lastEventAt: new Date(lead.at),
      ...migratedActivityFields({ subject: { kind: subjectKind, id: subjectId }, reasons }),
    },
  });
});

const itemOf = (subjectKind: ActivitySubjectKind, subjectId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: {
          memberId: BRUNO_MEMBER_ID,
          subjectKey: activitySubjectKey(subjectKind, subjectId),
        },
      },
      select: { state: true, reason: true, sourceKeys: true, tier: true, hasOpenRequest: true },
    }),
  );

interface SendOptions {
  readonly at: number;
  readonly postId?: string;
}

const fabiaSends = Effect.fn("test.fabiaSends")(function* ({ at, postId }: SendOptions) {
  const id = createId();
  const eventId = createUlid(at);

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId,
      createdAt: at,
      content: textDocument("Can you check the launch copy?"),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
    },
    ctx: FABIA_CTX,
  });

  return { id, eventId };
});

const createConversation = Effect.fn("test.createConversation")(function* (at: number) {
  const postId = createId();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt: at,
      eventId: createUlid(at),
    },
    ctx: FABIA_CTX,
  });

  return postId;
});

const brunoReadsThrough = (entryId: string) =>
  runMutator(circleChatClientMutators.markRead, {
    args: { teamId: ALL_HANDS_TEAM_ID, entryId },
    ctx: BRUNO_CTX,
  });

describe("[zero.client] circleChat.markRead clears what the reader has seen", () => {
  it.effect(
    "settles and reads a mention and an inline reply once the read marker passes them, and keeps later ones",
    Effect.fn(
      function* () {
        const now = Date.now();
        const read = yield* fabiaSends({ at: now + 1000 });
        const replied = yield* fabiaSends({ at: now + 2000 });
        const unread = yield* fabiaSends({ at: now + 3000 });

        yield* seedItem({
          subjectKind: "chatMessage",
          subjectId: read.id,
          circleId: ALL_HANDS_TEAM_ID,
          reasons: [entry("mentioned", read.id)],
        });
        yield* seedItem({
          subjectKind: "chatMessage",
          subjectId: replied.id,
          circleId: ALL_HANDS_TEAM_ID,
          reasons: [entry("repliedToYou", replied.id)],
        });
        yield* seedItem({
          subjectKind: "chatMessage",
          subjectId: unread.id,
          circleId: ALL_HANDS_TEAM_ID,
          reasons: [entry("mentioned", unread.id)],
        });

        yield* brunoReadsThrough(replied.eventId);

        expect(yield* itemOf("chatMessage", read.id)).toMatchObject({
          state: "seen",
          sourceKeys: [],
          hasOpenRequest: false,
        });
        expect(yield* itemOf("chatMessage", replied.id)).toMatchObject({
          state: "seen",
          hasOpenRequest: false,
        });
        expect(yield* itemOf("chatMessage", unread.id)).toMatchObject({
          state: "new",
          reason: "mentioned",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps Waiting on you, and reads conversation activity only once the conversation is caught up",
    Effect.fn(
      function* () {
        const now = Date.now();
        const caughtUp = yield* createConversation(now);
        const behind = yield* createConversation(now + 500);
        const caughtUpReply = yield* fabiaSends({ at: now + 1000, postId: caughtUp });
        const behindReply = yield* fabiaSends({ at: now + 2000, postId: behind });

        yield* seedItem({
          subjectKind: "conversation",
          subjectId: caughtUp,
          circleId: ALL_HANDS_TEAM_ID,
          reasons: [entry("inConversation", caughtUpReply.id)],
        });
        yield* seedItem({
          subjectKind: "conversation",
          subjectId: behind,
          circleId: ALL_HANDS_TEAM_ID,
          reasons: [entry("inConversation", behindReply.id), entry("waitingOnYou", null)],
        });

        yield* brunoReadsThrough(caughtUpReply.eventId);

        expect(yield* itemOf("conversation", caughtUp)).toMatchObject({ state: "seen" });
        expect(yield* itemOf("conversation", behind)).toMatchObject({
          state: "new",
          sourceKeys: [`n-inConversation-${behindReply.id}`, "n-waitingOnYou-none"],
        });

        yield* brunoReadsThrough(behindReply.eventId);

        expect(yield* itemOf("conversation", behind)).toMatchObject({
          state: "seen",
          reason: "waitingOnYou",
          tier: "needsYou",
          hasOpenRequest: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.client] message.readMessages clears what the reader has seen", () => {
  it.effect(
    "reads a direct message and keeps what is waiting on the reader until they reply",
    Effect.fn(
      function* () {
        yield* seedItem({
          subjectKind: "dm",
          subjectId: FABIA_MEMBER_ID,
          circleId: null,
          reasons: [entry("direct", "dm-message-1"), entry("waitingOnYou", "dm-message-1")],
        });

        yield* runMutator(messageClientMutators.readMessages, {
          args: { fromMemberId: FABIA_MEMBER_ID },
          ctx: BRUNO_CTX,
        });

        expect(yield* itemOf("dm", FABIA_MEMBER_ID)).toMatchObject({
          state: "seen",
          tier: "needsYou",
          hasOpenRequest: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "reads a direct message row whose newest event is the reader's own agent reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const partnerId = createId();
        const agentReplyId = createId();
        yield* db.memberChatMessage.createMany({
          data: [
            {
              id: partnerId,
              content: textDocument("can you check the invoice?"),
              fromMemberId: FABIA_MEMBER_ID,
              toMemberId: BRUNO_MEMBER_ID,
              createdAt: new Date(AT),
              updatedAt: new Date(AT),
            },
            {
              id: agentReplyId,
              content: textDocument("The invoice was paid on Monday."),
              fromMemberId: BRUNO_MEMBER_ID,
              toMemberId: FABIA_MEMBER_ID,
              createdAt: new Date(AT + 60_000),
              updatedAt: new Date(AT + 60_000),
            },
          ],
        });
        yield* seedItem({
          subjectKind: "dm",
          subjectId: FABIA_MEMBER_ID,
          circleId: null,
          reasons: [entry("direct", partnerId)],
        });
        yield* db.activityItem.update({
          where: {
            memberId_subjectKey: {
              memberId: BRUNO_MEMBER_ID,
              subjectKey: activitySubjectKey("dm", FABIA_MEMBER_ID),
            },
          },
          data: { lastStreamKey: dmStreamKey(AT + 60_000, agentReplyId), unread: true },
        });

        yield* runMutator(messageClientMutators.readMessages, {
          args: { fromMemberId: FABIA_MEMBER_ID },
          ctx: BRUNO_CTX,
        });

        expect(yield* itemOf("dm", FABIA_MEMBER_ID)).toMatchObject({ state: "seen" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "settles and reads a direct message once the reader replies",
    Effect.fn(
      function* () {
        yield* seedItem({
          subjectKind: "dm",
          subjectId: FABIA_MEMBER_ID,
          circleId: null,
          reasons: [entry("direct", "dm-message-1"), entry("waitingOnYou", "dm-message-1")],
        });

        yield* runMutator(messageClientMutators.create, {
          args: {
            id: createId(),
            content: textDocument("on it"),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: AT + 1000,
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* itemOf("dm", FABIA_MEMBER_ID)).toMatchObject({
          state: "seen",
          tier: "worthKnowing",
          hasOpenRequest: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
