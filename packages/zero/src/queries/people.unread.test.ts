import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { personQueries } from "#queries/people";

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

describe("people.myPeople unread counters", () => {
  it.effect("preserves badge totals through unread transitions and participant deactivation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const viewer = yield* db.user.findUniqueOrThrow({ where: { id: BRUNO_USER_ID } });

      yield* db.memberChatConversation.deleteMany({});
      yield* db.memberChatConversation.createMany({
        data: [
          {
            id: "unread-incoming",
            fromMemberId: AUSTIN_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            unreadCount: 3,
          },
          {
            id: "read-incoming",
            fromMemberId: FABIA_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            unreadCount: 0,
          },
          {
            id: "unread-outgoing",
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            unreadCount: 8,
          },
        ],
      });
      const query = personQueries.myPeople.fn({ args: undefined, ctx });
      const readCounters = runZQL(query).pipe(
        Effect.map((people) => people.flatMap(({ fromConversations }) => fromConversations)),
      );
      const initial = yield* readCounters;
      expect(initial.map(({ id }) => id).sort()).toEqual(["read-incoming", "unread-incoming"]);

      yield* db.memberChatConversation.update({
        where: { id: "read-incoming" },
        data: { markedUnreadAt: new Date(1000) },
      });
      const original = yield* runZQL(
        personQueries.conversations.fn({ args: { fromOthers: true }, ctx }),
      );
      const unread = yield* readCounters;
      const total = (rows: typeof unread) =>
        rows.reduce(
          (count, row) => count + Math.max(row.unreadCount, row.markedUnreadAt != null ? 1 : 0),
          0,
        );
      expect(total(unread)).toBe(4);
      expect(total(unread)).toBe(total(original));

      yield* db.user.update({ where: { id: BRUNO_USER_ID }, data: { firstName: null } });
      expect(yield* readCounters).toEqual([]);
      yield* db.user.update({
        where: { id: BRUNO_USER_ID },
        data: { firstName: viewer.firstName },
      });
      expect(total(yield* readCounters)).toBe(4);

      yield* db.memberChatConversation.updateMany({
        where: { toMemberId: BRUNO_MEMBER_ID },
        data: { unreadCount: 0, markedUnreadAt: null },
      });
      expect(total(yield* readCounters)).toBe(0);
      yield* db.memberChatConversation.update({
        where: { id: "read-incoming" },
        data: { unreadCount: 2 },
      });
      expect(total(yield* readCounters)).toBe(2);
      yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });
      expect(total(yield* readCounters)).toBe(0);
      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });
      expect(yield* readCounters).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
