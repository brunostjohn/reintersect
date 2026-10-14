import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_FORMATTED_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Array, Duration, Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { dmExtrasQueries } from "#queries/dmExtras";
import { personQueries } from "#queries/people";

const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const DAY = Duration.toMillis(Duration.days(1));

const message = (id: string, from: string, to: string, at: number) => ({
  id,
  fromMemberId: from,
  toMemberId: to,
  content: { type: "doc", content: [] },
  createdAt: new Date(at),
});

describe("people.myPeople pins and latest messages", () => {
  it.effect(
    "carries my latest message to each person and only my own pin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();

        yield* db.memberChatMessage.createMany({
          data: [
            message("dm-mine-old", BRUNO_MEMBER_ID, FABIA_MEMBER_ID, now - 2 * DAY),
            message("dm-mine-new", BRUNO_MEMBER_ID, FABIA_MEMBER_ID, now - DAY),
            message("dm-theirs", FABIA_MEMBER_ID, BRUNO_MEMBER_ID, now),
            message("dm-other-pair", AUSTIN_MEMBER_ID, FABIA_MEMBER_ID, now),
          ],
        });
        yield* db.memberPersonPin.createMany({
          data: [
            {
              id: "pin-mine",
              memberId: BRUNO_MEMBER_ID,
              pinnedMemberId: FABIA_MEMBER_ID,
              position: "a0",
            },
            {
              id: "pin-austins",
              memberId: AUSTIN_MEMBER_ID,
              pinnedMemberId: FABIA_MEMBER_ID,
              position: "a0",
            },
            {
              id: "pin-austins-other",
              memberId: AUSTIN_MEMBER_ID,
              pinnedMemberId: BRUNO_RE_MEMBER_ID,
              position: "a1",
            },
          ],
        });

        const people = yield* runZQL(personQueries.myPeople.fn({ args: undefined, ctx }));
        const byId = new Map(Array.map(people, (person) => [person.id, person] as const));

        expect(byId.get(FABIA_MEMBER_ID)?.toChatMessages?.id).toBe("dm-mine-new");
        expect(byId.get(FABIA_MEMBER_ID)?.fromChatMessages?.id).toBe("dm-theirs");
        expect(byId.get(FABIA_MEMBER_ID)?.pinnedBy?.id).toBe("pin-mine");
        expect(byId.get(AUSTIN_MEMBER_ID)?.pinnedBy ?? null).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("people.circleCoActivity", () => {
  it.effect(
    "lists teammates who wrote lately in circles I joined",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();

        yield* db.conversationCard.createMany({
          data: [
            { id: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID, titleText: "Plan" },
            { id: AUSTIN_FORMATTED_POST_ID, teamId: AUSTIN_TEAM_ID, titleText: "Austin" },
          ],
          skipDuplicates: true,
        });

        const outsider = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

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
              memberId: BRUNO_RE_MEMBER_ID,
              lastMessageAt: new Date(now - 40 * DAY),
            },
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: BRUNO_MEMBER_ID,
              lastMessageAt: new Date(now),
            },
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: outsider.id,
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
          personQueries.circleCoActivity.fn({ args: { since: now - 14 * DAY }, ctx }),
        );

        expect(Array.map(rows, ({ memberId }) => memberId)).toStrictEqual([FABIA_MEMBER_ID]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("people.mentionedMeSince", () => {
  it.effect(
    "lists recent mentions of me with who made them",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();
        const item = {
          subjectKind: "conversation" as const,
          subjectId: ALL_HANDS_DISCUSSION_POST_ID,
          tier: "needsYou" as const,
          lastEventAt: new Date(now),
        };

        yield* db.activityItem.createMany({
          data: [
            {
              ...item,
              id: "mention-recent",
              memberId: BRUNO_MEMBER_ID,
              subjectKey: "recent",
              reason: "mentioned",
              reasonActorId: FABIA_MEMBER_ID,
              reasonAt: new Date(now - DAY),
            },
            {
              ...item,
              id: "mention-old",
              memberId: BRUNO_MEMBER_ID,
              subjectKey: "old",
              reason: "mentioned",
              reasonActorId: AUSTIN_MEMBER_ID,
              reasonAt: new Date(now - 60 * DAY),
            },
            {
              ...item,
              id: "waiting",
              memberId: BRUNO_MEMBER_ID,
              subjectKey: "waiting",
              reason: "waitingOnYou",
              reasonActorId: AUSTIN_MEMBER_ID,
              reasonAt: new Date(now),
            },
            {
              ...item,
              id: "someone-else",
              memberId: FABIA_MEMBER_ID,
              subjectKey: "someone-else",
              reason: "mentioned",
              reasonActorId: BRUNO_MEMBER_ID,
              reasonAt: new Date(now),
            },
          ],
        });

        const rows = yield* runZQL(
          personQueries.mentionedMeSince.fn({ args: { since: now - 30 * DAY }, ctx }),
        );

        expect(Array.map(rows, ({ id, reasonActorId }) => ({ id, reasonActorId }))).toStrictEqual([
          { id: "mention-recent", reasonActorId: FABIA_MEMBER_ID },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("dmExtras.myPairStates", () => {
  it.effect(
    "lists only DM pairs I am part of in this workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.dmPairState.createMany({
          data: [
            {
              id: "pair-bruno-fabia",
              organizationId: REINTERSECT_ORG_ID,
              memberAId: BRUNO_MEMBER_ID,
              memberBId: FABIA_MEMBER_ID,
              waitingOnMemberIds: [BRUNO_MEMBER_ID],
            },
            {
              id: "pair-austin-bruno",
              organizationId: REINTERSECT_ORG_ID,
              memberAId: AUSTIN_MEMBER_ID,
              memberBId: BRUNO_MEMBER_ID,
            },
            {
              id: "pair-austin-fabia",
              organizationId: REINTERSECT_ORG_ID,
              memberAId: AUSTIN_MEMBER_ID,
              memberBId: FABIA_MEMBER_ID,
              waitingOnMemberIds: [AUSTIN_MEMBER_ID],
            },
            {
              id: "pair-other-workspace",
              organizationId: SANDBOX_ORG_ID,
              memberAId: BRUNO_MEMBER_ID,
              memberBId: AUSTIN_MEMBER_ID,
            },
          ],
        });

        const rows = yield* runZQL(dmExtrasQueries.myPairStates.fn({ args: {}, ctx }));

        expect(Array.map(rows, ({ id }) => id).sort()).toStrictEqual([
          "pair-austin-bruno",
          "pair-bruno-fabia",
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
