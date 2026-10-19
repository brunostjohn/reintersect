import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { createAllDbsLayer, runMutator, runZQL, validParagraphContent } from "#__test__/index";
import { notificationsClientMutators } from "#mutations/index";
import { circleChatQueries } from "#queries/circleChat";

const ctx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const teamId = ALL_HANDS_TEAM_ID;
const prefix = "unified-attention-";
const sentAt = Date.UTC(2026, 9, 9);

const seedCards = Effect.gen(function* () {
  const db = yield* PrismaService;
  const membership = yield* db.teamMember.findUniqueOrThrow({
    where: { teamId_memberId: { teamId, memberId: FABIA_MEMBER_ID } },
  });

  yield* Effect.forEach(["waiting", "unread", "ordinary", "muted", "other-person"], (key, index) =>
    Effect.gen(function* () {
      const id = `${prefix}${key}`;

      yield* db.teamMessageBoardPost.create({
        data: {
          id,
          teamId,
          authorId: BRUNO_MEMBER_ID,
          title: validParagraphContent,
          content: validParagraphContent,
        },
      });
      yield* db.conversationCard.create({
        data: { id, teamId, titleText: id, lastMessageAt: new Date(sentAt + index * 1000) },
      });
      yield* db.conversationMember.create({
        data: {
          teamId,
          postId: id,
          memberId: key === "other-person" ? BRUNO_MEMBER_ID : FABIA_MEMBER_ID,
          participant: true,
          waitingOn: key === "waiting" || key === "other-person",
        },
      });
      yield* db.teamMessageBoardPostSubscriber.create({
        data: {
          postId: id,
          teamMemberId: membership.id,
          hasUnreadActivity: key === "unread" || key === "muted",
          notificationPreference: key === "muted" ? "muted" : "default",
        },
      });
    }),
  );
});

const args = { teamId, tab: "needsMe", search: prefix, dir: "backward", limit: 50 } as const;

const ids = <T extends { id: string }>(rows: ReadonlyArray<T>) => rows.map(({ id }) => id);

describe("unified conversation attention", () => {
  it.effect(
    "keeps waiting conversations after reading and excludes muted or other people's attention",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCards;
        const earlierCircle = yield* db.team.create({
          data: {
            name: "Earlier circle",
            slug: "unified-earlier",
            emoji: "circle",
            orgId: REINTERSECT_ORG_ID,
          },
        });
        const earlierMembership = yield* db.teamMember.create({
          data: { teamId: earlierCircle.id, memberId: FABIA_MEMBER_ID, role: "member" },
        });
        const otherMembership = yield* db.teamMember.findUniqueOrThrow({
          where: { teamId_memberId: { teamId, memberId: BRUNO_MEMBER_ID } },
        });

        yield* db.teamMessageBoardPostSubscriber.createMany({
          data: [earlierMembership, otherMembership].map(({ id }) => ({
            postId: `${prefix}ordinary`,
            teamMemberId: id,
            hasUnreadActivity: true,
            notificationPreference: "default" as const,
          })),
        });

        const rows = yield* runZQL(circleChatQueries.conversations.fn({ args, ctx }));
        const board = yield* runZQL(circleChatQueries.conversationView.fn({ args, ctx }));

        expect(ids(rows)).toEqual([`${prefix}unread`, `${prefix}waiting`]);
        expect(ids(board)).toEqual(ids(rows));
        expect(rows[0]?.post?.subscribers).toHaveLength(1);
        expect(rows[1]?.post?.subscribers).toHaveLength(0);

        yield* db.team.update({ where: { id: teamId }, data: { kind: "chat" } });
        yield* Effect.forEach(["unread", "waiting"], (key) =>
          runMutator(notificationsClientMutators.markReadByReadKey, {
            args: { readKey: NotificationKeys.post(`${prefix}${key}`) },
            ctx,
          }),
        );

        expect(ids(yield* runZQL(circleChatQueries.conversations.fn({ args, ctx })))).toEqual([
          `${prefix}waiting`,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("preserves the same phase, participant and search results in both displays", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedCards;
      yield* db.conversationCard.update({
        where: { id: `${prefix}ordinary` },
        data: { phase: "quiet" },
      });

      const filtered = {
        ...args,
        tab: "all" as const,
        phases: ["quiet" as const],
        participant: FABIA_MEMBER_ID,
      };
      const list = yield* runZQL(circleChatQueries.conversations.fn({ args: filtered, ctx }));
      const board = yield* runZQL(circleChatQueries.conversationView.fn({ args: filtered, ctx }));

      expect(ids(list)).toEqual([`${prefix}ordinary`]);
      expect(ids(board)).toEqual(ids(list));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
  it.effect("returns every matching conversation beyond the legacy board cap", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const cards = Array.from({ length: 305 }, (_, index) => ({
        id: `${prefix}large-${index}`,
        teamId,
        titleText: `${prefix}large-${index}`,
      }));

      yield* db.teamMessageBoardPost.createMany({
        data: cards.map(({ id }) => ({
          id,
          teamId,
          authorId: BRUNO_MEMBER_ID,
          title: validParagraphContent,
          content: validParagraphContent,
        })),
      });
      yield* db.conversationCard.createMany({ data: cards });

      const rows = yield* runZQL(
        circleChatQueries.conversationView.fn({
          args: { teamId, tab: "all", search: `${prefix}large-` },
          ctx,
        }),
      );

      expect(rows).toHaveLength(305);
      expect(new Set(ids(rows)).size).toBe(305);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
