import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { GetCirclesLive } from "./getCircles";
import { GetConversationContentsLive } from "./getConversationContents";
import { GetConversationRepliesLive } from "./getConversationReplies";
import { GetConversationsLive } from "./getConversations";

const BRUNO = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const asBruno = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.provideService(effect, CurrentUser, BRUNO);

const circleIds = asBruno(GetCirclesLive()).pipe(
  Effect.map((circles) => circles.map(({ id }) => id)),
);

const frensConversations = asBruno(GetConversationsLive({ circleId: FRENS_TEAM_ID })).pipe(
  Effect.map(({ conversations }) => conversations),
);

const firstFrensPost = asBruno(GetConversationContentsLive({ conversationId: testPostId(0) }));

const allHandsReplies = asBruno(
  GetConversationRepliesLive({ conversationId: ALL_HANDS_DISCUSSION_POST_ID }),
).pipe(Effect.map(({ replies }) => replies));

const disableTeamMember = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.update({
      where: { teamId_memberId: { teamId, memberId: BRUNO_MEMBER_ID } },
      data: { disabled: true },
    }),
  );

const deactivateMember = Effect.flatMap(PrismaService, (db) =>
  db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } }),
);

describe("agent tool circle access", () => {
  it.effect(
    "stops serving a circle once the member is removed from it",
    () =>
      Effect.gen(function* () {
        expect(yield* circleIds).toEqual(
          expect.arrayContaining([FRENS_TEAM_ID, ALL_HANDS_TEAM_ID]),
        );
        expect(yield* frensConversations).not.toHaveLength(0);
        expect((yield* firstFrensPost).id).toBe(testPostId(0));

        yield* disableTeamMember(FRENS_TEAM_ID);

        const remainingCircles = yield* circleIds;

        expect(remainingCircles).not.toContain(FRENS_TEAM_ID);
        expect(remainingCircles).toContain(ALL_HANDS_TEAM_ID);
        expect(yield* frensConversations).toHaveLength(0);
        expect((yield* Effect.flip(firstFrensPost))._tag).toBe("ConversationNotFoundError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "stops serving a conversation's replies once the member is removed from its circle",
    () =>
      Effect.gen(function* () {
        expect(yield* allHandsReplies).not.toHaveLength(0);

        yield* disableTeamMember(ALL_HANDS_TEAM_ID);

        expect(yield* allHandsReplies).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "stops serving every circle once the member is removed from the workspace",
    () =>
      Effect.gen(function* () {
        expect(yield* circleIds).not.toHaveLength(0);

        yield* deactivateMember;

        expect(yield* circleIds).toHaveLength(0);
        expect(yield* frensConversations).toHaveLength(0);
        expect(yield* allHandsReplies).toHaveLength(0);
        expect((yield* Effect.flip(firstFrensPost))._tag).toBe("ConversationNotFoundError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
