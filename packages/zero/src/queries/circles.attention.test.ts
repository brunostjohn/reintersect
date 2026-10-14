import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_FORMATTED_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Duration, Effect } from "effect";
import { createAllDbsLayer, queryJoins, runZQL } from "#__test__/index";
import { circleQueries } from "#queries/circles";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const DAY = Duration.toMillis(Duration.days(1));

interface CardOptions {
  readonly postId: string;
  readonly teamId: string;
}

const ensureCard = ({ postId, teamId }: CardOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationCard.upsert({
      where: { id: postId },
      create: { id: postId, teamId, titleText: "Pricing sign-off" },
      update: {},
    }),
  );

describe("circles.waitingOnMe", () => {
  it("checks circle access from the caller's waiting rows instead of from every circle", () => {
    const joins = queryJoins(circleQueries.waitingOnMe.fn({ args: undefined, ctx: brunoContext }));

    expect(joins.find(({ path }) => path === "conversationMember>team")).toMatchObject({
      flip: false,
    });
    expect(joins.find(({ path }) => path === "conversationMember>team>teamMembers")).toMatchObject({
      flip: false,
    });
  });

  it.effect(
    "lists conversations waiting on me in circles I can read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureCard({ postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* ensureCard({ postId: AUSTIN_FORMATTED_POST_ID, teamId: AUSTIN_TEAM_ID });
        yield* db.conversationMember.createMany({
          data: [
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: BRUNO_MEMBER_ID,
              waitingOn: true,
              waitingSince: new Date(),
            },
            {
              teamId: AUSTIN_TEAM_ID,
              postId: AUSTIN_FORMATTED_POST_ID,
              memberId: BRUNO_MEMBER_ID,
              waitingOn: true,
              waitingSince: new Date(),
            },
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: FABIA_MEMBER_ID,
              waitingOn: true,
              waitingSince: new Date(),
            },
          ],
        });

        const rows = yield* runZQL(
          circleQueries.waitingOnMe.fn({ args: undefined, ctx: brunoContext }),
        );

        expect(Array.map(rows, ({ teamId, postId }) => ({ teamId, postId }))).toStrictEqual([
          { teamId: ALL_HANDS_TEAM_ID, postId: ALL_HANDS_DISCUSSION_POST_ID },
        ]);
        expect(rows[0]?.card?.titleText).toBe("Pricing sign-off");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circles.myUnreadMentions", () => {
  it.effect(
    "returns only my unread, unarchived mention notifications",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const base = { memberId: BRUNO_MEMBER_ID, body: "Mentioned you", data: {} };

        yield* db.notification.deleteMany({ where: { memberId: BRUNO_MEMBER_ID } });
        yield* db.notification.createMany({
          data: [
            {
              ...base,
              id: "mention-unread",
              notificationType: "person-mentioned-in-comment",
              deleteKeys: [`team::${ALL_HANDS_TEAM_ID}`],
            },
            {
              ...base,
              id: "mention-read",
              notificationType: "person-mentioned-in-post",
              isRead: true,
              deleteKeys: [`team::${ALL_HANDS_TEAM_ID}`],
            },
            {
              ...base,
              id: "mention-archived",
              notificationType: "person-mentioned-in-post",
              isArchived: true,
              deleteKeys: [`team::${ALL_HANDS_TEAM_ID}`],
            },
            { ...base, id: "reply", notificationType: "new-post-reply" },
            {
              ...base,
              id: "someone-else",
              memberId: FABIA_MEMBER_ID,
              notificationType: "person-mentioned-in-comment",
            },
          ],
        });

        const rows = yield* runZQL(
          circleQueries.myUnreadMentions.fn({ args: undefined, ctx: brunoContext }),
        );

        expect(Array.map(rows, ({ id }) => id)).toStrictEqual(["mention-unread"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circles.recentParticipants", () => {
  it.effect(
    "lists other people who wrote lately in public circles I can read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { visibility: "public" } });
        yield* ensureCard({ postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* ensureCard({ postId: AUSTIN_FORMATTED_POST_ID, teamId: AUSTIN_TEAM_ID });
        yield* db.conversationMember.createMany({
          data: [
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: FABIA_MEMBER_ID,
              lastMessageAt: new Date(now - DAY),
            },
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: AUSTIN_MEMBER_ID,
              lastMessageAt: new Date(now - 30 * DAY),
            },
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: BRUNO_MEMBER_ID,
              lastMessageAt: new Date(now),
            },
            {
              teamId: AUSTIN_TEAM_ID,
              postId: AUSTIN_FORMATTED_POST_ID,
              memberId: AUSTIN_MEMBER_ID,
              lastMessageAt: new Date(now),
            },
          ],
        });

        const rows = yield* runZQL(
          circleQueries.recentParticipants.fn({
            args: { teamIds: [ALL_HANDS_TEAM_ID, AUSTIN_TEAM_ID], since: now - 14 * DAY },
            ctx: brunoContext,
          }),
        );

        expect(Array.map(rows, ({ teamId, memberId }) => ({ teamId, memberId }))).toStrictEqual([
          { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
        ]);
        expect(rows[0]?.member?.user?.firstName).toBeTruthy();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
