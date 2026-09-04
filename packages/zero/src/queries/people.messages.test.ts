import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { builder } from "#builder";
import { isActive, paginate } from "#helpers/index";
import { personQueries } from "#queries/people";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};
const args = { personId: AUSTIN_MEMBER_ID, dir: "backward", limit: 100, start: null } as const;

const seedMessages = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.createMany({
    data: [
      { id: "dm-page-1", fromMemberId: BRUNO_MEMBER_ID, toMemberId: AUSTIN_MEMBER_ID },
      { id: "dm-page-2", fromMemberId: AUSTIN_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
      { id: "dm-page-3", fromMemberId: BRUNO_MEMBER_ID, toMemberId: AUSTIN_MEMBER_ID },
      { id: "dm-page-other", fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
      { id: "dm-page-self", fromMemberId: BRUNO_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
    ].map((message, index) => ({
      ...message,
      createdAt: new Date(Date.UTC(2100, 0, 1, 0, 0, index)),
      content: validParagraphContent,
    })),
  });
  yield* db.memberChatMessageReaction.create({
    data: {
      id: "dm-page-reaction",
      messageId: "dm-page-3",
      memberId: AUSTIN_MEMBER_ID,
      emoji: "👍",
    },
  });
});

describe("people.messagesPaginated", () => {
  it.effect("preserves complete rows, including both participant profiles and reactions", () =>
    Effect.gen(function* () {
      yield* seedMessages;

      const original = builder.memberChatMessage
        .where(({ or, and, cmp }) =>
          or(
            and(cmp("fromMemberId", "=", ctx.memberId), cmp("toMemberId", "=", args.personId)),
            and(cmp("fromMemberId", "=", args.personId), cmp("toMemberId", "=", ctx.memberId)),
          ),
        )
        .whereExists("fromMember", isActive)
        .whereExists("toMember", isActive)
        .related("fromMember", (q) => q.related("user"))
        .related("toMember", (q) => q.related("user"))
        .related("reactions", (q) =>
          q.orderBy("createdAt", "asc").related("member", (member) => member.related("user")),
        );
      const rows = yield* runZQL(personQueries.messagesPaginated.fn({ args, ctx }));

      expect(rows).toEqual(yield* runZQL(paginate(original, args)));
      expect(rows.slice(0, 3).map(({ id }) => id)).toEqual(["dm-page-3", "dm-page-2", "dm-page-1"]);
      expect(rows[0]?.fromMember?.user?.id).toBe(BRUNO_USER_ID);
      expect(rows[0]?.toMember?.user?.id).toBe(AUSTIN_USER_ID);
      expect(rows[0]?.reactions[0]?.member?.user?.id).toBe(AUSTIN_USER_ID);
      expect(rows.some(({ id }) => id === "dm-page-other" || id === "dm-page-self")).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("paginates both directions without crossing the participant pair", () =>
    Effect.gen(function* () {
      yield* seedMessages;

      const first = yield* runZQL(
        personQueries.messagesPaginated.fn({ args: { ...args, limit: 2 }, ctx }),
      );
      const cursor = { id: "dm-page-2", createdAt: Date.UTC(2100, 0, 1, 0, 0, 1) };
      const older = yield* runZQL(
        personQueries.messagesPaginated.fn({ args: { ...args, start: cursor, limit: 1 }, ctx }),
      );
      const newer = yield* runZQL(
        personQueries.messagesPaginated.fn({
          args: { ...args, dir: "forward", start: cursor },
          ctx,
        }),
      );

      expect(first.map(({ id }) => id)).toEqual(["dm-page-3", "dm-page-2"]);
      expect(older.map(({ id }) => id)).toEqual(["dm-page-1"]);
      expect(newer.map(({ id }) => id)).toEqual(["dm-page-3"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("does not expose the pair to another member or workspace membership", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedMessages;
      const sandbox = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });
      const otherContexts = [
        { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID },
        { memberId: sandbox.id, userId: BRUNO_USER_ID, orgId: SANDBOX_ORG_ID },
      ];

      yield* Effect.forEach(otherContexts, (otherCtx) =>
        Effect.gen(function* () {
          const rows = yield* runZQL(personQueries.messagesPaginated.fn({ args, ctx: otherCtx }));

          expect(rows.every(({ id }) => !id.startsWith("dm-page-"))).toBe(true);
        }),
      );
      expect(
        yield* runZQL(
          personQueries.messagesPaginated.fn({ args: { ...args, personId: "missing" }, ctx }),
        ),
      ).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  for (const memberId of [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID]) {
    it.effect(`preserves the active-membership check for ${memberId}`, () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMessages;
        yield* db.member.update({ where: { id: memberId }, data: { deactivated: true } });

        expect(yield* runZQL(personQueries.messagesPaginated.fn({ args, ctx }))).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    );
  }

  for (const userId of [BRUNO_USER_ID, AUSTIN_USER_ID]) {
    it.effect(`preserves the completed-profile check for ${userId}`, () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMessages;
        yield* db.user.update({ where: { id: userId }, data: { firstName: null } });

        expect(yield* runZQL(personQueries.messagesPaginated.fn({ args, ctx }))).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    );
  }
});
