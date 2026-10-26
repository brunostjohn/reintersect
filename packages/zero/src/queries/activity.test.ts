import type { ActivityItemState, ActivityTier } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { activityQueries } from "#queries/activity";
import { circleChatQueries } from "#queries/circleChat";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const BASE_AT = Date.UTC(2026, 9, 11, 9);

interface ItemSeed {
  readonly memberId?: string;
  readonly subjectId: string;
  readonly tier: ActivityTier;
  readonly state?: ActivityItemState;
  readonly urgency?: number;
  readonly minutes: number;
  readonly seenAt?: Date;
  readonly unread?: boolean;
  readonly deletedAt?: Date;
  readonly snoozedUntil?: Date;
  readonly hasOpenRequest?: boolean;
  readonly subjectKind?: "agentChat" | "appPublishRequest";
  readonly id?: string;
}

const seedItem = Effect.fn("test.seedActivityItem")(function* ({
  memberId = BRUNO_MEMBER_ID,
  subjectId,
  tier,
  state = "new",
  urgency = 0,
  minutes,
  seenAt,
  unread = false,
  deletedAt,
  snoozedUntil,
  hasOpenRequest = false,
  subjectKind = "agentChat",
  id = createId(),
}: ItemSeed) {
  const db = yield* PrismaService;
  const at = new Date(BASE_AT + minutes * 60_000);

  yield* db.activityItem.create({
    data: {
      id,
      memberId,
      subjectKey: `${subjectKind}:${subjectId}`,
      subjectKind,
      subjectId,
      circleId: ALL_HANDS_TEAM_ID,
      tier,
      reason: tier === "needsYou" ? "agentApproval" : "agentDone",
      reasonAt: at,
      lastEventAt: at,
      urgency,
      state,
      seenAt: seenAt ?? null,
      unread,
      deletedAt: deletedAt ?? null,
      snoozedUntil: snoozedUntil ?? null,
      hasOpenRequest,
    },
  });

  return id;
});

const needsYou = runZQL(
  activityQueries.needsYou.fn({ args: { limit: 30, dir: "backward" }, ctx: BRUNO_CTX }),
);

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("activity.needsYou", () => {
  it.effect(
    "leaves subject kinds deployed builds can't render out of their queries, not the new list",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const shown = yield* seedItem({ subjectId: "shown", tier: "needsYou", minutes: 1 });

          const request = yield* db.activityItem.create({
            select: { id: true },
            data: {
              memberId: BRUNO_MEMBER_ID,
              unread: true,
              subjectKey: "appPublishRequest:request-1",
              subjectKind: "appPublishRequest",
              subjectId: "request-1",
              tier: "needsYou",
              reason: "appActivity",
              reasonAt: new Date(BASE_AT + 120_000),
              lastEventAt: new Date(BASE_AT + 120_000),
              state: "new",
            },
          });

          const subjectKey = "appPublishRequest:request-1";
          const byId = activityQueries.byId.fn({ args: { id: request.id }, ctx: BRUNO_CTX });
          const bySubject = activityQueries.bySubject.fn({ args: { subjectKey }, ctx: BRUNO_CTX });
          const row = activityQueries.row.fn({ args: { id: request.id }, ctx: BRUNO_CTX });
          const rowBySubject = activityQueries.rowBySubject.fn({
            args: { subjectKey },
            ctx: BRUNO_CTX,
          });

          expect((yield* needsYou).map(({ id }) => id)).toStrictEqual([shown]);
          expect(yield* runZQL(byId)).toBeUndefined();
          expect(yield* runZQL(bySubject)).toBeUndefined();
          expect(yield* listIds()).toStrictEqual([request.id, shown]);
          expect((yield* runZQL(row))?.id).toBe(request.id);
          expect((yield* runZQL(rowBySubject))?.id).toBe(request.id);
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "lists the member's open needs-you items, urgent first, then newest",
    () =>
      withDbs(
        Effect.gen(function* () {
          const older = yield* seedItem({ subjectId: "older", tier: "needsYou", minutes: 1 });
          const newer = yield* seedItem({ subjectId: "newer", tier: "needsYou", minutes: 5 });
          const urgent = yield* seedItem({
            subjectId: "call",
            tier: "needsYou",
            urgency: 2,
            minutes: 0,
          });
          yield* seedItem({ subjectId: "done", tier: "needsYou", state: "done", minutes: 9 });
          yield* seedItem({ subjectId: "snoozed", tier: "needsYou", state: "snoozed", minutes: 9 });
          yield* seedItem({ subjectId: "fyi", tier: "worthKnowing", minutes: 9 });
          yield* seedItem({
            memberId: FABIA_MEMBER_ID,
            subjectId: "fabia",
            tier: "needsYou",
            minutes: 9,
          });

          const rows = yield* needsYou;

          expect(rows.map(({ id }) => id)).toStrictEqual([urgent, newer, older]);
          expect(rows[0]?.circle?.id).toBe(ALL_HANDS_TEAM_ID);
          const withoutOpened = yield* runZQL(
            activityQueries.needsYou.fn({
              args: { limit: 30, dir: "backward", excludeIds: [newer] },
              ctx: BRUNO_CTX,
            }),
          );
          expect(withoutOpened.map(({ id }) => id)).toEqual([urgent, older]);
        }),
      ),
    { timeout: 30_000 },
  );
});

const listIds = (args: Partial<Parameters<typeof activityQueries.list.fn>[0]["args"]> = {}) =>
  runZQL(
    activityQueries.list.fn({ args: { limit: 30, dir: "backward", ...args }, ctx: BRUNO_CTX }),
  ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

describe("activity.list", () => {
  it.effect(
    "lists the member's visible rows by latest activity and filters to unread",
    () =>
      withDbs(
        Effect.gen(function* () {
          const read = yield* seedItem({ subjectId: "read", tier: "needsYou", minutes: 5 });
          const unread = yield* seedItem({
            subjectId: "unread",
            tier: "worthKnowing",
            unread: true,
            minutes: 3,
          });
          const older = yield* seedItem({ subjectId: "older", tier: "worthKnowing", minutes: 1 });
          yield* seedItem({
            subjectId: "deleted",
            tier: "worthKnowing",
            unread: true,
            deletedAt: new Date(BASE_AT),
            minutes: 9,
          });
          yield* seedItem({
            subjectId: "snoozed",
            tier: "needsYou",
            unread: true,
            snoozedUntil: new Date(BASE_AT + 86_400_000),
            minutes: 9,
          });
          const untilReply = yield* seedItem({
            subjectId: "until-reply",
            tier: "needsYou",
            unread: true,
            minutes: 9,
          });
          yield* Effect.flatMap(PrismaService, (db) =>
            db.activityItem.update({ where: { id: untilReply }, data: { snoozeUntilReply: true } }),
          );
          yield* seedItem({
            memberId: FABIA_MEMBER_ID,
            subjectId: "fabia",
            tier: "needsYou",
            unread: true,
            minutes: 9,
          });

          expect(yield* listIds()).toStrictEqual([read, unread, older]);
          expect(yield* listIds({ unread: true })).toStrictEqual([unread]);
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "pages both ways through rows that share a timestamp",
    () =>
      withDbs(
        Effect.gen(function* () {
          const ids = ["a", "b", "c", "d"].map((letter) => `activity${letter}`);
          yield* Effect.forEach(ids, (id) =>
            seedItem({ id, subjectId: id, tier: "worthKnowing", minutes: 2 }),
          );
          const lastEventAt = BASE_AT + 2 * 60_000;

          const first = yield* listIds({ limit: 2 });
          const second = yield* listIds({ limit: 2, start: { id: "activityc", lastEventAt } });
          const back = yield* listIds({
            limit: 2,
            dir: "forward",
            start: { id: "activityb", lastEventAt },
          });

          expect(first).toStrictEqual(["activityd", "activityc"]);
          expect(second).toStrictEqual(["activityb", "activitya"]);
          expect(back).toStrictEqual(["activityc", "activityd"]);
        }),
      ),
    { timeout: 30_000 },
  );
});

describe("activity.unreadCount", () => {
  it.effect(
    "counts only the member's unread rows that are neither deleted nor snoozed",
    () =>
      withDbs(
        Effect.gen(function* () {
          const unread = yield* seedItem({
            subjectId: "unread",
            tier: "worthKnowing",
            unread: true,
            minutes: 1,
          });
          yield* seedItem({ subjectId: "read", tier: "needsYou", minutes: 2 });
          yield* seedItem({
            subjectId: "deleted",
            tier: "needsYou",
            unread: true,
            deletedAt: new Date(BASE_AT),
            minutes: 3,
          });
          yield* seedItem({
            subjectId: "snoozed",
            tier: "needsYou",
            unread: true,
            snoozedUntil: new Date(BASE_AT + 86_400_000),
            minutes: 4,
          });
          yield* seedItem({
            memberId: FABIA_MEMBER_ID,
            subjectId: "fabia",
            tier: "needsYou",
            unread: true,
            minutes: 5,
          });

          const rows = yield* runZQL(
            activityQueries.unreadCount.fn({ args: undefined, ctx: BRUNO_CTX }),
          );

          expect(rows.map(({ id }) => id)).toStrictEqual([unread]);
        }),
      ),
    { timeout: 30_000 },
  );
});

describe("activity.openRequestCount", () => {
  it.effect(
    "counts the member's listed rows that need them, publish requests included",
    () =>
      withDbs(
        Effect.gen(function* () {
          const approval = yield* seedItem({
            subjectId: "approval",
            tier: "needsYou",
            hasOpenRequest: true,
            minutes: 1,
          });
          const publish = yield* seedItem({
            subjectId: "publish",
            subjectKind: "appPublishRequest",
            tier: "needsYou",
            hasOpenRequest: true,
            minutes: 2,
          });
          yield* seedItem({ subjectId: "answered", tier: "needsYou", minutes: 3 });
          yield* seedItem({
            subjectId: "deleted",
            tier: "needsYou",
            hasOpenRequest: true,
            deletedAt: new Date(BASE_AT),
            minutes: 4,
          });
          yield* seedItem({
            subjectId: "snoozed",
            tier: "needsYou",
            hasOpenRequest: true,
            snoozedUntil: new Date(BASE_AT + 86_400_000),
            minutes: 5,
          });
          yield* seedItem({
            memberId: FABIA_MEMBER_ID,
            subjectId: "fabia",
            tier: "needsYou",
            hasOpenRequest: true,
            minutes: 6,
          });

          const rows = yield* runZQL(
            activityQueries.openRequestCount.fn({ args: undefined, ctx: BRUNO_CTX }),
          );

          expect(rows.map(({ id }) => id)).toStrictEqual([publish, approval]);
        }),
      ),
    { timeout: 30_000 },
  );
});

describe("activity.worthKnowing", () => {
  it.effect(
    "keeps rows seen during this visit and drops older seen rows",
    () =>
      withDbs(
        Effect.gen(function* () {
          const visitStart = BASE_AT + 10 * 60_000;
          const unread = yield* seedItem({ subjectId: "unread", tier: "worthKnowing", minutes: 1 });
          const seenNow = yield* seedItem({
            subjectId: "seen-now",
            tier: "worthKnowing",
            state: "seen",
            minutes: 2,
            seenAt: new Date(visitStart + 60_000),
          });
          yield* seedItem({
            subjectId: "seen-before",
            tier: "worthKnowing",
            state: "seen",
            minutes: 3,
            seenAt: new Date(visitStart - 60_000),
          });

          const rows = yield* runZQL(
            activityQueries.worthKnowing.fn({
              args: { limit: 30, dir: "backward", keepSeenSince: visitStart },
              ctx: BRUNO_CTX,
            }),
          );

          expect(rows.map(({ id }) => id)).toStrictEqual([seenNow, unread]);
        }),
      ),
    { timeout: 30_000 },
  );
});

describe("activity.bySubject", () => {
  it.effect(
    "finds only the member's own item for a subject",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* seedItem({
            memberId: FABIA_MEMBER_ID,
            subjectId: ALL_HANDS_DISCUSSION_POST_ID,
            tier: "needsYou",
            minutes: 1,
          });

          const row = yield* runZQL(
            activityQueries.bySubject.fn({
              args: { subjectKey: `agentChat:${ALL_HANDS_DISCUSSION_POST_ID}` },
              ctx: BRUNO_CTX,
            }),
          );

          expect(row).toBeUndefined();
        }),
      ),
    { timeout: 30_000 },
  );
});

const DOC = { type: "doc", content: [{ type: "paragraph" }] };

const seedChatMessageItem = Effect.fn("test.seedChatMessageItem")(function* (teamId: string) {
  const db = yield* PrismaService;

  const author = yield* db.actor.findFirstOrThrow({
    where: { memberId: FABIA_MEMBER_ID },
    select: { id: true },
  });
  const message = yield* db.teamMessageBoardPostComment.create({
    data: { teamId, authorId: author.id, content: DOC },
    select: { id: true },
  });
  const at = new Date(BASE_AT);

  yield* db.activityItem.create({
    data: {
      id: createId(),
      memberId: BRUNO_MEMBER_ID,
      subjectKey: `chatMessage:${message.id}`,
      subjectKind: "chatMessage",
      subjectId: message.id,
      tier: "needsYou",
      reason: "repliedToYou",
      reasonActorId: FABIA_MEMBER_ID,
      reasonAt: at,
      lastEventAt: at,
    },
  });

  return message.id;
});

const fileInto = Effect.fn("test.fileChatMessage")(function* (messageId: string) {
  const db = yield* PrismaService;

  const author = yield* db.actor.findFirstOrThrow({
    where: { memberId: FABIA_MEMBER_ID },
    select: { id: true },
  });
  const post = yield* db.teamMessageBoardPost.create({
    data: { title: DOC, content: DOC, teamId: ALL_HANDS_TEAM_ID, authorId: author.id },
    select: { id: true },
  });

  yield* db.conversationCard.create({
    data: { id: post.id, teamId: ALL_HANDS_TEAM_ID, titleText: "Weekly planning call" },
  });
  yield* db.teamMessageBoardPostComment.update({
    where: { id: messageId },
    data: { postId: post.id },
  });

  return post.id;
});

describe("activity items about a chat message", () => {
  it.effect(
    "carry the message's circle and follow it into the conversation it is filed into",
    () =>
      withDbs(
        Effect.gen(function* () {
          const open = yield* seedChatMessageItem(ALL_HANDS_TEAM_ID);

          const [unfiled] = (yield* needsYou).filter(({ subjectId }) => subjectId === open);

          expect(unfiled?.circle ?? null).toBeNull();
          expect(unfiled?.message?.team?.id).toBe(ALL_HANDS_TEAM_ID);
          expect(unfiled?.message?.postId ?? null).toBeNull();

          const postId = yield* fileInto(open);
          const [filed] = (yield* needsYou).filter(({ subjectId }) => subjectId === open);

          const card = yield* runZQL(
            circleChatQueries.relatedCard.fn({ args: { postId }, ctx: BRUNO_CTX }),
          );

          expect(filed?.message?.postId).toBe(postId);
          expect(filed?.message?.post).not.toHaveProperty("card");
          expect(card?.titleText).toBe("Weekly planning call");
          expect(filed?.message?.post?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "never expose a message in a circle the member is not in",
    () =>
      withDbs(
        Effect.gen(function* () {
          const hidden = yield* seedChatMessageItem(FABIA_TEAM_ID);

          const [row] = (yield* needsYou).filter(({ subjectId }) => subjectId === hidden);

          expect(row?.id).toBeDefined();
          expect(row?.message ?? null).toBeNull();
        }),
      ),
    { timeout: 30_000 },
  );
});

describe("activity.retained", () => {
  it.effect(
    "retains requested done rows without admitting another member's items or changing pending counts",
    () =>
      withDbs(
        Effect.gen(function* () {
          const done = yield* seedItem({
            subjectId: "retained-done",
            tier: "needsYou",
            state: "done",
            minutes: 1,
          });
          const other = yield* seedItem({
            memberId: FABIA_MEMBER_ID,
            subjectId: "other-done",
            tier: "needsYou",
            state: "done",
            minutes: 1,
          });
          yield* seedItem({
            subjectId: "unrequested-done",
            tier: "needsYou",
            state: "done",
            minutes: 1,
          });
          const rows = yield* runZQL(
            activityQueries.retained.fn({ args: { ids: [done, other] }, ctx: BRUNO_CTX }),
          );
          expect(rows.map(({ id }) => id)).toEqual([done]);
          expect(yield* needsYou).toEqual([]);
        }),
      ),
    { timeout: 30_000 },
  );
});
