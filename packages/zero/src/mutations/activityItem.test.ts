import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Effect, Exit, Option, TestClock } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  createAllDbsLayer,
  migratedActivityFields,
  runMutator,
  runTransaction,
} from "#__test__/index";
import { replyActivityFromChat } from "#mutations/activityChat";
import { ActivitySnoozeInvalidError, activityItemClientMutators } from "#mutations/activityItem";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FABIA_CTX = { ...BRUNO_CTX, memberId: FABIA_MEMBER_ID };

const AT = new Date("2026-10-11T09:00:00Z");

const HOUR_MS = 3_600_000;

const DAY_MS = 24 * HOUR_MS;

const SUBJECT_KEY = `conversation:${ALL_HANDS_DISCUSSION_POST_ID}`;

const WAITING: ActivityReasonEntry = {
  reason: "waitingOnYou",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT.getTime(),
  sourceKey: "n-waiting",
  target: null,
  verb: "answer",
};

const seedItem = Effect.gen(function* () {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.activityItem.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      subjectKey: SUBJECT_KEY,
      subjectKind: "conversation",
      subjectId: ALL_HANDS_DISCUSSION_POST_ID,
      tier: "needsYou",
      reason: "waitingOnYou",
      reasonActorId: FABIA_MEMBER_ID,
      reasonAt: AT,
      reasons: [WAITING],
      sourceKeys: [WAITING.sourceKey],
      primaryVerb: "answer",
      lastEventAt: AT,
      ...migratedActivityFields({
        subject: { kind: "conversation", id: ALL_HANDS_DISCUSSION_POST_ID },
        reasons: [WAITING],
      }),
    },
  });

  return id;
});

const itemById = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.activityItem.findUniqueOrThrow({ where: { id } }));

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("[zero.client] activity mutators", () => {
  it.effect(
    "marks an item done and undoes it",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;

          yield* runMutator(activityItemClientMutators.done, {
            args: { id, via: "keyboard" },
            ctx: BRUNO_CTX,
          });
          expect((yield* itemById(id)).state).toBe("done");

          yield* runMutator(activityItemClientMutators.undone, { args: { id }, ctx: BRUNO_CTX });
          expect(yield* itemById(id)).toMatchObject({
            state: "new",
            doneAt: null,
            tier: "needsYou",
            hasOpenRequest: true,
          });
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "undoes a delete by restoring exactly the requests it dismissed",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const id = createId();
          const mentions = Array.makeBy(
            10,
            (index): ActivityReasonEntry => ({
              ...WAITING,
              reason: "mentioned",
              verb: "reply",
              at: AT.getTime() + index,
              sourceKey: `n-mention-${index}`,
              target: `c-${index}`,
            }),
          );
          const kept = Array.takeRight(mentions, 8);

          yield* db.activityItem.create({
            data: {
              id,
              memberId: BRUNO_MEMBER_ID,
              subjectKey: SUBJECT_KEY,
              subjectKind: "conversation",
              subjectId: ALL_HANDS_DISCUSSION_POST_ID,
              tier: "needsYou",
              reason: "mentioned",
              reasonAt: AT,
              reasons: [...kept],
              lastEventAt: AT,
              ...migratedActivityFields({
                subject: { kind: "conversation", id: ALL_HANDS_DISCUSSION_POST_ID },
                reasons: mentions,
              }),
            },
          });
          yield* db.activityRequestRecord.create({
            data: {
              memberId: BRUNO_MEMBER_ID,
              requestIdentity: "mention:c-0",
              kind: "settled",
              at: AT,
            },
          });

          yield* runMutator(activityItemClientMutators.done, {
            args: { id, via: "keyboard" },
            ctx: BRUNO_CTX,
          });
          const records = yield* db.activityRequestRecord.findMany({
            where: { memberId: BRUNO_MEMBER_ID },
            select: { requestIdentity: true, kind: true },
            orderBy: { requestIdentity: "asc" },
          });

          expect(records).toHaveLength(10);
          expect(records[0]).toEqual({ requestIdentity: "mention:c-0", kind: "settled" });

          yield* runMutator(activityItemClientMutators.undone, { args: { id }, ctx: BRUNO_CTX });
          const restored = yield* itemById(id);

          expect(restored).toMatchObject({ state: "new", deletedAt: null, deleteUndo: null });
          expect(
            Array.map(
              restored.openRequests as ReadonlyArray<{ identity: string }>,
              ({ identity }) => identity,
            ),
          ).toEqual(Array.map(Array.drop(mentions, 1), ({ target }) => `mention:${target}`));
          expect(
            yield* db.activityRequestRecord.findMany({
              where: { memberId: BRUNO_MEMBER_ID },
              select: { requestIdentity: true, kind: true },
            }),
          ).toEqual([{ requestIdentity: "mention:c-0", kind: "settled" }]);
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses another member's item",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;

          const result = yield* runMutator(activityItemClientMutators.done, {
            args: { id, via: "button" },
            ctx: FABIA_CTX,
          }).pipe(Effect.exit);

          expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
          expect((yield* itemById(id)).state).toBe("new");
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "snoozes until a time and rejects one outside the next 30 days",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;

          const invalid = yield* runMutator(activityItemClientMutators.snooze, {
            args: { id, preset: "tomorrow", until: null },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit);

          expect(Exit.isFailure(invalid)).toBe(true);
          expect(invalid).toStrictEqual(
            Exit.fail(
              new ActivitySnoozeInvalidError({
                id,
                message: "The snooze time must be in the next 30 days",
              }),
            ),
          );

          yield* runMutator(activityItemClientMutators.snooze, {
            args: { id, preset: "untilReply", until: null },
            ctx: BRUNO_CTX,
          });
          expect(yield* itemById(id)).toMatchObject({
            state: "snoozed",
            snoozeUntilReply: true,
            snoozedReason: "waitingOnYou",
          });

          yield* runMutator(activityItemClientMutators.unsnooze, { args: { id }, ctx: BRUNO_CTX });
          expect((yield* itemById(id)).state).toBe("new");
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "snoozes until a typed time without a preset, inside the next 30 days only",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;
          const now = Date.now();
          const rejected = new ActivitySnoozeInvalidError({
            id,
            message: "The snooze time must be in the next 30 days",
          });

          const refusals = yield* Effect.forEach(
            [now - 60_000, now + 31 * DAY_MS, null],
            (refused) =>
              runMutator(activityItemClientMutators.snooze, {
                args: { id, preset: null, until: refused },
                ctx: BRUNO_CTX,
              }).pipe(Effect.exit),
          );

          expect(refusals).toStrictEqual([
            Exit.fail(rejected),
            Exit.fail(rejected),
            Exit.fail(rejected),
          ]);
          expect((yield* itemById(id)).state).toBe("new");

          const until = now + 2 * HOUR_MS;

          yield* runMutator(activityItemClientMutators.snooze, {
            args: { id, preset: null, until },
            ctx: BRUNO_CTX,
          });
          expect(yield* itemById(id)).toMatchObject({
            state: "snoozed",
            snoozedUntil: new Date(until),
            snoozeUntilReply: false,
          });
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "marks an item seen without clearing it",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;

          yield* runMutator(activityItemClientMutators.markSeen, { args: { id }, ctx: BRUNO_CTX });

          expect(yield* itemById(id)).toMatchObject({
            state: "seen",
            tier: "needsYou",
            newCount: 0,
          });
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "opens, marks unread and opens again while the request stays open",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;
          const open = runMutator(activityItemClientMutators.open, {
            args: { id },
            ctx: BRUNO_CTX,
          });

          yield* open;
          const opened = yield* itemById(id);
          expect(opened).toMatchObject({
            unread: false,
            manualUnread: false,
            hasOpenRequest: true,
          });
          yield* TestClock.adjust("1 minute");
          yield* open;
          expect((yield* itemById(id)).updatedAt).toStrictEqual(opened.updatedAt);

          yield* runMutator(activityItemClientMutators.markUnread, {
            args: { id },
            ctx: BRUNO_CTX,
          });
          expect(yield* itemById(id)).toMatchObject({ unread: true, manualUnread: true });

          yield* open;
          expect(yield* itemById(id)).toMatchObject({
            unread: false,
            manualUnread: false,
            hasOpenRequest: true,
          });
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "deletes once, dismissing the request until undone",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;
          const remove = runMutator(activityItemClientMutators.remove, {
            args: { id },
            ctx: BRUNO_CTX,
          });

          yield* remove;
          const deleted = yield* itemById(id);
          expect(deleted).toMatchObject({ hasOpenRequest: false });
          expect(deleted.deletedAt).not.toBeNull();
          yield* TestClock.adjust("1 minute");
          yield* remove;
          expect((yield* itemById(id)).deletedAt).toStrictEqual(deleted.deletedAt);

          yield* runMutator(activityItemClientMutators.undone, { args: { id }, ctx: BRUNO_CTX });
          expect(yield* itemById(id)).toMatchObject({ deletedAt: null, hasOpenRequest: true });
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses to open, mark unread or delete another member's item",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;

          const refused = { args: { id }, ctx: FABIA_CTX };
          const results = [
            yield* runMutator(activityItemClientMutators.open, refused).pipe(Effect.exit),
            yield* runMutator(activityItemClientMutators.markUnread, refused).pipe(Effect.exit),
            yield* runMutator(activityItemClientMutators.remove, refused).pipe(Effect.exit),
          ];

          expect(results).toStrictEqual(
            Array.makeBy(3, () => Exit.fail(new NoSuchElementException())),
          );
        }),
      ),
    { timeout: 30_000 },
  );
});

interface StoredRowFlags {
  readonly unread: boolean;
  readonly deletedAt: Date | null;
  readonly snoozedUntil: Date | null;
  readonly snoozeUntilReply: boolean;
}

const stateOfRow = ({ unread, deletedAt, snoozedUntil, snoozeUntilReply }: StoredRowFlags) => {
  if (deletedAt !== null) return "done";

  if (snoozedUntil !== null || snoozeUntilReply) return "snoozed";

  return unread ? "new" : "seen";
};

const derivedLegacyColumns = (id: string) =>
  Effect.map(itemById(id), (row) => ({
    state: row.state,
    tier: row.tier,
    derived: {
      state: stateOfRow(row),
      tier: row.hasOpenRequest ? "needsYou" : "worthKnowing",
    },
  }));

describe("[zero.client] activity mutators for deployed clients", () => {
  it.effect(
    "accept the args deployed builds send and keep state and tier derived from the row",
    () =>
      withDbs(
        Effect.gen(function* () {
          const id = yield* seedItem;
          const steps = [
            () => runMutator(activityItemClientMutators.markSeen, { args: { id }, ctx: BRUNO_CTX }),
            () =>
              runMutator(activityItemClientMutators.snooze, {
                args: { id, preset: "untilReply", until: null },
                ctx: BRUNO_CTX,
              }),
            () => runMutator(activityItemClientMutators.unsnooze, { args: { id }, ctx: BRUNO_CTX }),
            () =>
              runMutator(activityItemClientMutators.done, {
                args: { id, via: "button" },
                ctx: BRUNO_CTX,
              }),
            () => runMutator(activityItemClientMutators.undone, { args: { id }, ctx: BRUNO_CTX }),
          ];
          const states = yield* Effect.forEach(steps, (step) =>
            Effect.flatMap(step(), () => derivedLegacyColumns(id)),
          );

          expect(Array.map(states, ({ state }) => state)).toEqual([
            "seen",
            "snoozed",
            "seen",
            "done",
            "seen",
          ]);
          expect(Array.map(states, ({ state, tier }) => ({ state, tier }))).toEqual(
            Array.map(states, ({ derived }) => derived),
          );
        }),
      ),
    { timeout: 30_000 },
  );
});

const DOC = { type: "doc", content: [{ type: "paragraph" }] };

const REPLIED: ActivityReasonEntry = {
  reason: "repliedToYou",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT.getTime(),
  sourceKey: "n-replied",
  target: null,
  verb: "reply",
};

const seedChatMessageItem = Effect.fn("test.seedChatMessageItem")(function* (
  postId: string | null,
) {
  const db = yield* PrismaService;
  const id = createId();

  const author = yield* db.actor.findFirstOrThrow({
    where: { memberId: FABIA_MEMBER_ID },
    select: { id: true },
  });
  const message = yield* db.teamMessageBoardPostComment.create({
    data: { postId, teamId: ALL_HANDS_TEAM_ID, authorId: author.id, content: DOC },
    select: { id: true },
  });

  yield* db.activityItem.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      subjectKey: `chatMessage:${message.id}`,
      subjectKind: "chatMessage",
      subjectId: message.id,
      circleId: ALL_HANDS_TEAM_ID,
      tier: "needsYou",
      reason: "repliedToYou",
      reasonActorId: FABIA_MEMBER_ID,
      reasonAt: AT,
      reasons: [REPLIED],
      sourceKeys: [REPLIED.sourceKey],
      primaryVerb: "reply",
      target: message.id,
      lastEventAt: AT,
      ...migratedActivityFields({
        subject: { kind: "chatMessage", id: message.id },
        reasons: [REPLIED],
      }),
    },
  });

  return id;
});

describe("[zero.client] replyActivityFromChat", () => {
  it.effect(
    "settles an item about a chat message when the member replies in its conversation",
    () =>
      withDbs(
        Effect.gen(function* () {
          const filed = yield* seedChatMessageItem(ALL_HANDS_DISCUSSION_POST_ID);
          const unfiled = yield* seedChatMessageItem(null);

          yield* runTransaction(
            replyActivityFromChat({
              memberId: BRUNO_MEMBER_ID,
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              filedPostId: Option.some(ALL_HANDS_DISCUSSION_POST_ID),
              replyToMessageId: null,
              eventId: createUlid(AT.getTime() + HOUR_MS),
              at: AT.getTime() + HOUR_MS,
            }),
          );

          expect(yield* itemById(filed)).toMatchObject({ state: "seen", hasOpenRequest: false });
          expect(yield* itemById(unfiled)).toMatchObject({ state: "new", hasOpenRequest: true });
        }),
      ),
    { timeout: 30_000 },
  );
});
