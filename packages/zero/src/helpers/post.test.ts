import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { builder } from "#builder";
import { myPostSub, postReactions, topCommenters } from "#helpers/index";
import { postQueries } from "#queries/posts";

describe("postReactions", () => {
  it.effect(
    "should include reaction chain: createdByTeamMember -> member -> user",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", ALL_HANDS_TEAM_ID)
            .whereExists("reactions")
            .related("reactions", postReactions)
            .limit(5),
        );

        const [postWithReactions] = result;
        expect(postWithReactions).toBeDefined();

        const [firstReaction] = postWithReactions?.reactions ?? [];
        expect(firstReaction?.createdByTeamMember).toBeDefined();
        expect(firstReaction?.createdByTeamMember?.member).toBeDefined();
        expect(firstReaction?.createdByTeamMember?.member?.user).toBeDefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "relates an external reactor's actor with the workspace it came from",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const connection = yield* db.teamConnection.create({ data: { status: "active" } });
        const slackPeer = yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "slack",
            role: "peer",
            status: "active",
            displayName: "Acme",
          },
        });
        const reactor = yield* db.actor.create({
          data: {
            kind: "external",
            sourcePeerId: slackPeer.id,
            externalUserId: "U0ACME01",
            displayName: "Jordan Lee",
            externalWorkspaceName: "Acme",
            avatarUrl: "https://avatars.example.com/jordan.png",
          },
        });
        const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID },
          select: { id: true },
        });
        const reaction = yield* db.teamMessageBoardPostReaction.create({
          data: { id: createId(), postId: post.id, actorId: reactor.id, emoji: "🎉" },
        });

        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("id", "=", post.id)
            .related("reactions", postReactions)
            .one(),
        );

        expect(result?.reactions.find(({ id }) => id === reaction.id)).toMatchObject({
          createdByTeamMemberId: null,
          actor: {
            id: reactor.id,
            kind: "external",
            displayName: "Jordan Lee",
            externalWorkspaceName: "Acme",
            avatarUrl: "https://avatars.example.com/jordan.png",
            sourcePeer: { kind: "slack", displayName: "Acme" },
          },
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("topCommenters", () => {
  it.effect(
    "should load member → user chain ordered by rank",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Find a post in All Hands.
        const post = yield* db.teamMessageBoardPost.findFirst({
          where: { teamId: ALL_HANDS_TEAM_ID },
          select: { id: true },
        });

        expect(post).toBeDefined();

        // Insert top commenter rows
        yield* db.teamMessageBoardPostTopCommenter.createMany({
          data: [
            { id: createId(), postId: post!.id, memberId: BRUNO_MEMBER_ID, rank: 1 },
            { id: createId(), postId: post!.id, memberId: FABIA_MEMBER_ID, rank: 2 },
          ],
        });

        // Query via ZQL helper
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("id", "=", post!.id)
            .related("topCommenters", topCommenters)
            .one(),
        );

        expect(result).toBeDefined();
        expect(result!.topCommenters).toHaveLength(2);

        // Verify ordering by rank asc
        expect(result!.topCommenters[0]!.rank).toBe(1);
        expect(result!.topCommenters[1]!.rank).toBe(2);

        // Verify member → user chain is loaded
        const first = result!.topCommenters[0]!;
        expect(first.member).toBeDefined();
        expect(first.member!.user).toBeDefined();
        expect(first.member!.user!.firstName).toBeDefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should return empty array when no top commenters exist",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.findFirst({
          where: { teamId: ALL_HANDS_TEAM_ID },
          select: { id: true },
        });

        expect(post).toBeDefined();

        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("id", "=", post!.id)
            .related("topCommenters", topCommenters)
            .one(),
        );

        expect(result).toBeDefined();
        expect(result!.topCommenters).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("myPostSub", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID };

  it.effect(
    "returns the member's subscription in each of their circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const posts = yield* Effect.all(
          [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID].map((teamId) =>
            Effect.gen(function* () {
              const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
                where: { teamId },
              });
              const membership = yield* db.teamMember.findUniqueOrThrow({
                where: { teamId_memberId: { teamId, memberId: BRUNO_MEMBER_ID } },
              });
              const subscriber = yield* db.teamMessageBoardPostSubscriber.upsert({
                where: {
                  postId_teamMemberId: { postId: post.id, teamMemberId: membership.id },
                },
                create: { id: createId(), postId: post.id, teamMemberId: membership.id },
                update: {},
              });

              return { post, subscriber };
            }),
          ),
        );
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where(
              "id",
              "IN",
              posts.map(({ post }) => post.id),
            )
            .related("subscribers", myPostSub(brunoCtx)),
        );

        expect(result).toHaveLength(2);
        for (const { post, subscriber } of posts) {
          expect(result.find(({ id }) => id === post.id)?.subscribers?.id).toBe(subscriber.id);
          expect(
            yield* runZQL(
              postQueries.isSubscribed.fn({
                args: { postId: post.id },
                ctx: { ...brunoCtx, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID },
              }),
            ),
          ).toMatchObject({ id: subscriber.id });
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
