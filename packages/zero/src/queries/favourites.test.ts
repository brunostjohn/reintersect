import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { favouriteQueries } from "#queries/favourites";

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

interface FavouriteSeed {
  readonly ownerId?: string;
  readonly position: string;
  readonly teamId?: string;
  readonly personId?: string;
  readonly memberAgentConversationId?: string;
}

const seedFavourite = Effect.fn("test.seedFavourite")(function* ({
  ownerId = BRUNO_MEMBER_ID,
  position,
  teamId,
  personId,
  memberAgentConversationId,
}: FavouriteSeed) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberFavourite.create({
    data: { id, ownerId, position, teamId, personId, memberAgentConversationId },
  });

  return id;
});

const seedConversation = Effect.fn("test.seedConversation")(function* (memberId: string) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: { id, memberId, organizationId: REINTERSECT_ORG_ID, title: "New Chat" },
  });

  return id;
});

const mine = (ctx: typeof BRUNO_CTX) => runZQL(favouriteQueries.mine.fn({ args: undefined, ctx }));

describe("favourites.mine", () => {
  it.effect(
    "returns the owner's favourites ordered by position with their targets resolved",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const teamFavouriteId = yield* seedFavourite({ position: "a2", teamId: ALL_HANDS_TEAM_ID });
        const personFavouriteId = yield* seedFavourite({
          position: "a0",
          personId: AUSTIN_MEMBER_ID,
        });
        const conversationFavouriteId = yield* seedFavourite({
          position: "a1",
          memberAgentConversationId: conversationId,
        });

        const rows = yield* mine(BRUNO_CTX);
        const foreign = yield* mine(AUSTIN_CTX);

        expect(rows.map(({ id }) => id)).toStrictEqual([
          personFavouriteId,
          conversationFavouriteId,
          teamFavouriteId,
        ]);
        expect(rows[0]?.person?.user?.firstName).toBe("Austin");
        expect(rows[1]?.memberAgentConversation?.id).toBe(conversationId);
        expect(rows[2]?.team?.teamMembers?.id).toBe(ALL_HANDS_OWNER_TEAM_MEMBER_ID);
        expect(foreign).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides circles the owner cannot access and people who are deactivated or the owner",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFavourite({ position: "a0", teamId: FABIA_TEAM_ID });
        yield* seedFavourite({ position: "a1", teamId: FRENS_TEAM_ID });
        yield* seedFavourite({ position: "a2", personId: FABIA_MEMBER_ID });
        yield* seedFavourite({ position: "a3", personId: BRUNO_MEMBER_ID });
        const visibleId = yield* seedFavourite({ position: "a4", teamId: ALL_HANDS_TEAM_ID });
        yield* db.teamMember.updateMany({
          where: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          data: { disabled: true },
        });
        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        const rows = yield* mine(BRUNO_CTX);

        expect(rows.map(({ id }) => id)).toStrictEqual([visibleId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides conversations the owner cannot access",
    () =>
      Effect.gen(function* () {
        const ownConversationId = yield* seedConversation(BRUNO_MEMBER_ID);
        const foreignConversationId = yield* seedConversation(AUSTIN_MEMBER_ID);
        yield* seedFavourite({ position: "a0", memberAgentConversationId: foreignConversationId });
        const visibleId = yield* seedFavourite({
          position: "a1",
          memberAgentConversationId: ownConversationId,
        });

        const rows = yield* mine(BRUNO_CTX);

        expect(rows.map(({ id }) => id)).toStrictEqual([visibleId]);
        expect(rows[0]?.memberAgentConversation?.member?.user?.firstName).toBe("Bruno");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
