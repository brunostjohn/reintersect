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
import { Array, Effect, Order } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { builder } from "#builder";
import { withAppInvocationHeader } from "#helpers/circleChat";
import { directHostedBlocks, isActive, paginate } from "#helpers/index";
import { voiceMemoPreviews } from "#helpers/voiceMemo";
import { personQueries } from "#queries/people";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};
const args = { personId: AUSTIN_MEMBER_ID, dir: "backward", limit: 100, start: null } as const;

interface TieStart {
  readonly id: string;
  readonly createdAt: number;
}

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
        )
        .related("agentReactions", (reaction) => reaction.orderBy("createdAt", "asc"))
        .related("attachments", (file) =>
          file.where("status", "=", "Uploaded").orderBy("createdAt", "asc"),
        )
        .related("voiceMemos", voiceMemoPreviews)
        .related("call")
        .related("appInvocationResult", withAppInvocationHeader)
        .related("integrationBlocks", directHostedBlocks(ctx))
        .related("replyToMessage", (reply) =>
          reply
            .where(({ or, and, cmp }) =>
              or(
                and(cmp("fromMemberId", "=", ctx.memberId), cmp("toMemberId", "=", args.personId)),
                and(cmp("fromMemberId", "=", args.personId), cmp("toMemberId", "=", ctx.memberId)),
              ),
            )
            .related("fromMember", (member) => member.related("user"))
            .related("appInvocationResult", (invocation) => invocation.related("app")),
        );
      const rows = yield* runZQL(personQueries.messagesPaginated.fn({ args, ctx }));

      expect(rows).toEqual(
        yield* runZQL(paginate(original, { ...args, orderBy: ["createdAt", "id"] })),
      );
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

  it.effect(
    "pages messages sent in the same millisecond without gaps, repeats or a reordered way back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const ids = ["dm-tie-a", "dm-tie-b", "dm-tie-c"];

        yield* seedMessages;
        yield* db.memberChatMessage.createMany({
          data: Array.map(ids, (id) => ({
            id,
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            createdAt: new Date(Date.UTC(2100, 0, 2)),
            content: validParagraphContent,
          })),
        });

        const page = (dir: "forward" | "backward", start: (typeof args)["start"] | TieStart) =>
          runZQL(
            personQueries.messagesPaginated.fn({ args: { ...args, limit: 1, dir, start }, ctx }),
          );
        const startOf = (row: TieStart | undefined) =>
          row === undefined ? null : { id: row.id, createdAt: row.createdAt };
        const idsOf = (rows: ReadonlyArray<TieStart>) => Array.map(rows, ({ id }) => id);

        const first = yield* page("backward", null);
        const second = yield* page("backward", startOf(first[0]));
        const third = yield* page("backward", startOf(second[0]));
        const back = yield* page("forward", startOf(third[0]));

        expect(
          Array.sort([...idsOf(first), ...idsOf(second), ...idsOf(third)], Order.string),
        ).toEqual(ids);
        expect(idsOf(back)).toEqual(idsOf(second));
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

describe("people.messageWithPeople", () => {
  const austinCtx = {
    memberId: AUSTIN_MEMBER_ID,
    userId: AUSTIN_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const fabiaCtx = { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID };
  const one = (id: string, as: typeof ctx) =>
    runZQL(personQueries.messageWithPeople.fn({ args: { id }, ctx: as }));

  it.effect("hands the sender and the recipient the message with both people", () =>
    Effect.gen(function* () {
      yield* seedMessages;

      const forSender = yield* one("dm-page-1", ctx);
      const forRecipient = yield* one("dm-page-1", austinCtx);
      const toSelf = yield* one("dm-page-self", ctx);

      expect(forSender).toMatchObject({
        id: "dm-page-1",
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: AUSTIN_MEMBER_ID,
        fromMember: { user: { id: BRUNO_USER_ID } },
        toMember: { user: { id: AUSTIN_USER_ID } },
      });
      expect(forRecipient?.id).toBe("dm-page-1");
      expect(forRecipient?.fromMember?.user?.id).toBe(BRUNO_USER_ID);
      expect(toSelf?.id).toBe("dm-page-self");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing to anyone else, for a missing id or from another workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedMessages;
      const sandbox = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });

      expect(yield* one("dm-page-1", fabiaCtx)).toBeUndefined();
      expect(yield* one("dm-page-missing", ctx)).toBeUndefined();
      expect(
        yield* one("dm-page-1", {
          memberId: sandbox.id,
          userId: BRUNO_USER_ID,
          orgId: SANDBOX_ORG_ID,
        }),
      ).toBeUndefined();
      expect(yield* one("dm-page-1", { ...fabiaCtx, memberId: BRUNO_MEMBER_ID })).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  for (const memberId of [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID]) {
    it.effect(`returns nothing once ${memberId} is deactivated`, () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMessages;
        yield* db.member.update({ where: { id: memberId }, data: { deactivated: true } });

        expect(yield* one("dm-page-1", ctx)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    );
  }
});

describe("people.messagesByIds", () => {
  const byIds = (messageIds: ReadonlyArray<string>, queryCtx = ctx, personId = AUSTIN_MEMBER_ID) =>
    runZQL(personQueries.messagesByIds.fn({ args: { personId, messageIds }, ctx: queryCtx }));

  it.effect("returns the asked-for messages of the pair in order, with their bodies", () =>
    Effect.gen(function* () {
      yield* seedMessages;

      const rows = yield* byIds(["dm-page-3", "dm-page-1", "dm-page-other", "dm-page-missing"]);

      expect(rows.map(({ id }) => id)).toEqual(["dm-page-1", "dm-page-3"]);
      expect(rows[1]?.reactions[0]?.member?.user?.id).toBe(AUSTIN_USER_ID);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing to someone outside the pair", () =>
    Effect.gen(function* () {
      yield* seedMessages;

      const outsider = {
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        orgId: REINTERSECT_ORG_ID,
      };

      expect(yield* byIds(["dm-page-1", "dm-page-2"], outsider)).toEqual([]);
      expect(yield* byIds(["dm-page-1"], outsider, BRUNO_MEMBER_ID)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("people.callMessage", () => {
  const callMessage = (queryCtx = ctx, personId = AUSTIN_MEMBER_ID) =>
    runZQL(personQueries.callMessage.fn({ args: { personId, callId: "dm-call" }, ctx: queryCtx }));

  const seedCall = Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.call.create({
      data: {
        id: "dm-call",
        organizationId: REINTERSECT_ORG_ID,
        createdById: BRUNO_MEMBER_ID,
        dmMemberAId: AUSTIN_MEMBER_ID < BRUNO_MEMBER_ID ? AUSTIN_MEMBER_ID : BRUNO_MEMBER_ID,
        dmMemberBId: AUSTIN_MEMBER_ID < BRUNO_MEMBER_ID ? BRUNO_MEMBER_ID : AUSTIN_MEMBER_ID,
        shareToken: "dm-call-share",
        roomName: "dm-call-room",
      },
    });
    yield* db.memberChatMessage.createMany({
      data: ["dm-call-started", "dm-call-scheduled"].map((id, index) => ({
        id,
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: AUSTIN_MEMBER_ID,
        kind: "call" as const,
        callId: "dm-call",
        content: validParagraphContent,
        createdAt: new Date(Date.UTC(2100, 0, 2, 0, 0, 1 - index)),
      })),
    });
  });

  it.effect("returns the pair's first message for the call", () =>
    Effect.gen(function* () {
      yield* seedCall;

      expect((yield* callMessage())?.id).toBe("dm-call-scheduled");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing to someone outside the pair", () =>
    Effect.gen(function* () {
      yield* seedCall;

      const outsider = {
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        orgId: REINTERSECT_ORG_ID,
      };

      expect(yield* callMessage(outsider)).toBeUndefined();
      expect(yield* callMessage(outsider, BRUNO_MEMBER_ID)).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
