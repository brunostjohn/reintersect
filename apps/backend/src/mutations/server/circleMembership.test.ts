import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { circleMembershipServerMutators } from "#mutations/server/circleMembership";
import { postReactionServerMutators } from "#mutations/server/postReaction";
import { teamMemberServerMutators } from "#mutations/server/teamMember";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const capturedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents);

describe("[zero.server] circleMembership pins", () => {
  it.effect(
    "captures pin, move and unpin once each",
    Effect.fn(
      function* () {
        yield* runMutator(circleMembershipServerMutators.pin, {
          args: { teamId: BRUNO_TEAM_ID, position: "a0" },
          ctx: bruno,
        });
        yield* runMutator(circleMembershipServerMutators.pin, {
          args: { teamId: BRUNO_TEAM_ID, position: "a0" },
          ctx: bruno,
        });
        yield* runMutator(circleMembershipServerMutators.movePin, {
          args: {
            teamId: BRUNO_TEAM_ID,
            position: "a1",
            beforeTeamId: null,
            afterTeamId: null,
            method: "menu",
          },
          ctx: bruno,
        });
        yield* runMutator(circleMembershipServerMutators.unpin, {
          args: { teamId: BRUNO_TEAM_ID },
          ctx: bruno,
        });
        yield* runMutator(circleMembershipServerMutators.unpin, {
          args: { teamId: BRUNO_TEAM_ID },
          ctx: bruno,
        });

        const captures = yield* capturedEvents;

        expect(Array.map(captures, ({ event }) => event)).toStrictEqual([
          "circle_pinned",
          "circle_pin_moved",
          "circle_unpinned",
        ]);
        expect(captures[0]?.properties).toMatchObject({
          target_circle_id: BRUNO_TEAM_ID,
          pin_count: 1,
        });
        expect(captures[1]?.properties).toMatchObject({ method: "menu" });
        expect(captures[2]?.properties).toMatchObject({ pin_count: 0 });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circle joining", () => {
  it.effect(
    "captures circle_joined when a peeking member reacts for the first time",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
          data: { joinedAt: null },
        });

        yield* runMutator(postReactionServerMutators.create, {
          args: {
            emoji: "🪐",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            id: createId(),
            createdAt: Date.now(),
          },
          ctx: fabia,
        });

        const joined = Array.filter(
          yield* capturedEvents,
          ({ event }) => event === "circle_joined",
        );

        expect(Array.map(joined, ({ properties }) => properties)).toStrictEqual([
          expect.objectContaining({ target_circle_id: ALL_HANDS_TEAM_ID, source: "reaction" }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaving a public circle un-joins without revoking access",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { visibility: "public" } });

        yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: fabia,
        });

        const membership = yield* db.teamMember.findUnique({
          where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
        });
        const events = Array.map(yield* capturedEvents, ({ event }) => event);

        expect(membership).toMatchObject({ disabled: false, joinedAt: null });
        expect(events).toContain("circle_unjoined");
        expect(events).not.toContain("circle_member_left");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
