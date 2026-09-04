import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NoActionsOnYourselfException, NotAllowedException } from "#effect/errors";
import { favouriteClientMutators } from "#mutations/favourite";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const AUSTIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const ALL_HANDS_TARGET = { _tag: "team", teamId: ALL_HANDS_TEAM_ID } as const;

const seedConversation = Effect.fn("test.seedConversation")(function* (memberId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: { id, memberId, organizationId: REINTERSECT_ORG_ID, title: "New Chat" },
  });

  return id;
});

const brunoFavourites = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.memberFavourite.findMany({
    where: { ownerId: BRUNO_MEMBER_ID },
    orderBy: { position: "asc" },
  });
});

const add = (
  target: Parameters<typeof favouriteClientMutators.add.fn>[0]["args"]["target"],
  ctx = BRUNO_CTX,
) =>
  runMutator(favouriteClientMutators.add, {
    args: { id: createId(), target, position: "a0" },
    ctx,
  }).pipe(Effect.exit);

describe("[zero.client] favourite.add", () => {
  it.effect(
    "appends one favourite per target kind and ignores repeats",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const id = createId();

        expect(yield* add(ALL_HANDS_TARGET)).toStrictEqual(Exit.succeed(undefined));
        expect(yield* add({ _tag: "person", personId: AUSTIN_MEMBER_ID })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* add({ _tag: "conversation", conversationId })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* add(ALL_HANDS_TARGET)).toStrictEqual(Exit.succeed(undefined));
        for (const _attempt of [1, 2]) {
          const replay = yield* runMutator(favouriteClientMutators.add, {
            args: { id, target: { _tag: "team", teamId: FRENS_TEAM_ID }, position: "zz" },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit);

          expect(replay).toStrictEqual(Exit.succeed(undefined));
        }

        const rows = yield* brunoFavourites;

        expect(
          rows.map((row) => row.teamId ?? row.personId ?? row.memberAgentConversationId),
        ).toStrictEqual([ALL_HANDS_TEAM_ID, AUSTIN_MEMBER_ID, conversationId, FRENS_TEAM_ID]);
        expect(
          rows.every(
            (row, index) => index === 0 || (rows[index - 1]?.position ?? "") < row.position,
          ),
        ).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects targets the caller cannot access and the caller themselves",
    () =>
      Effect.gen(function* () {
        const foreignConversationId = yield* seedConversation(AUSTIN_MEMBER_ID);
        const notAllowed = Exit.fail(
          new NotAllowedException({ message: "You don't have access to that item." }),
        );

        expect(yield* add({ _tag: "team", teamId: FABIA_TEAM_ID })).toStrictEqual(notAllowed);
        expect(
          yield* add({ _tag: "conversation", conversationId: foreignConversationId }),
        ).toStrictEqual(notAllowed);
        expect(yield* add({ _tag: "person", personId: BRUNO_MEMBER_ID })).toStrictEqual(
          Exit.fail(
            new NoActionsOnYourselfException({ message: "You can't add yourself to favorites." }),
          ),
        );
        expect(yield* brunoFavourites).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] favourite.remove", () => {
  it.effect(
    "removes the caller's favourite for the target and ignores repeats and other members",
    () =>
      Effect.gen(function* () {
        yield* add(ALL_HANDS_TARGET);
        yield* add({ _tag: "person", personId: AUSTIN_MEMBER_ID });

        const foreign = yield* runMutator(favouriteClientMutators.remove, {
          args: { target: ALL_HANDS_TARGET },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(foreign).toStrictEqual(Exit.succeed(undefined));
        expect(yield* brunoFavourites).toHaveLength(2);

        for (const _attempt of [1, 2]) {
          const removed = yield* runMutator(favouriteClientMutators.remove, {
            args: { target: ALL_HANDS_TARGET },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit);

          expect(removed).toStrictEqual(Exit.succeed(undefined));
        }

        const rows = yield* brunoFavourites;

        expect(rows.map((row) => row.personId)).toStrictEqual([AUSTIN_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] favourite.reorder", () => {
  it.effect(
    "moves the row between its neighbours and re-derives stale candidate positions",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* add(ALL_HANDS_TARGET);
        yield* add({ _tag: "person", personId: AUSTIN_MEMBER_ID });
        yield* add({ _tag: "conversation", conversationId });

        const [first, second, third] = yield* brunoFavourites;

        if (!(first && second && third)) throw new Error("expected three favourites");

        const moved = yield* runMutator(favouriteClientMutators.reorder, {
          args: { id: third.id, position: "zz", beforeId: first.id, afterId: second.id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(moved).toStrictEqual(Exit.succeed(undefined));

        const reordered = yield* brunoFavourites;

        expect(reordered.map(({ id }) => id)).toStrictEqual([first.id, third.id, second.id]);
        expect(reordered[1]?.position ?? "").not.toBe("zz");

        const foreign = yield* runMutator(favouriteClientMutators.reorder, {
          args: { id: second.id, position: "a", beforeId: null, afterId: first.id },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(foreign).toStrictEqual(Exit.succeed(undefined));
        expect((yield* brunoFavourites).map(({ id }) => id)).toStrictEqual([
          first.id,
          third.id,
          second.id,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
