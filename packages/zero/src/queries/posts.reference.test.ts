import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Array, Effect, Order } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { postCounts } from "#helpers/turnState";
import { postQueries } from "#queries/posts";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};

describe("posts.reference", () => {
  it("requests author identity, circle, the settled decision and reply counts without detail relationships", () => {
    const query = postQueries.reference.fn({ args: { postId: DECISION_DEMO_POST_ID }, ctx });
    const { ast } = asQueryInternals(query);

    expect(
      Array.sort(
        (ast.related ?? []).map(({ subquery }) => subquery.alias ?? ""),
        Order.string,
      ),
    ).toEqual(["author", "counts", "currentDecision", "team"]);
    const author = ast.related?.find(({ subquery }) => subquery.alias === "author")?.subquery;

    expect(
      Array.sort(
        (author?.related ?? []).map(({ subquery }) => subquery.alias ?? ""),
        Order.string,
      ),
    ).toEqual(["appInstall", "appStream", "member", "sourcePeer"]);
    expect(
      author?.related
        ?.find(({ subquery }) => subquery.alias === "member")
        ?.subquery.related?.map(({ subquery }) => subquery.alias),
    ).toEqual(["user"]);
  });

  it.effect("returns the post's preview fields and circle without detail relationships", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const args = { postId: DECISION_DEMO_POST_ID };
      yield* db.teamMessageBoardPostCounts.upsert({
        where: { id: args.postId },
        create: { id: args.postId, commentCount: 5 },
        update: { commentCount: 5 },
      });
      const reference = yield* runZQL(postQueries.reference.fn({ args, ctx }));
      const stored = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: args.postId },
        include: { author: { include: { member: { include: { user: true } } } }, team: true },
      });

      expect(reference?.id).toBe(DECISION_DEMO_POST_ID);
      expect(reference?.teamId).toBe(ALL_HANDS_TEAM_ID);
      expect(reference).toMatchObject({
        title: stored.title,
        content: stored.content,
        createdAt: stored.createdAt.getTime(),
        author: {
          id: stored.author.id,
          member: { user: { name: stored.author.member?.user.name } },
        },
        team: {
          id: stored.team.id,
          slug: stored.team.slug,
          name: stored.team.name,
          emoji: stored.team.emoji,
        },
      });
      expect(reference && postCounts(reference).commentCount).toBe(5);
      expect(reference).not.toHaveProperty("reactions");
      expect(reference).not.toHaveProperty("subscribers");
      expect(reference).toHaveProperty("currentDecision");
      expect(reference).not.toHaveProperty("memberAgentConversations");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides missing posts, inaccessible circles, and other workspaces", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const sandboxMember = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });
      const missing = yield* runZQL(
        postQueries.reference.fn({ args: { postId: "missing-post" }, ctx }),
      );
      const privatePost = yield* runZQL(
        postQueries.reference.fn({ args: { postId: FABIA_ONLY_MENTION_VISUAL_POST_ID }, ctx }),
      );
      const otherWorkspace = yield* runZQL(
        postQueries.reference.fn({
          args: { postId: DECISION_DEMO_POST_ID },
          ctx: { ...ctx, memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID },
        }),
      );

      expect(missing).toBeUndefined();
      expect(privatePost).toBeUndefined();
      expect(otherWorkspace).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "revokes access for disabled circle membership and deactivated workspace membership",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const args = { postId: DECISION_DEMO_POST_ID };
        const membership = {
          teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: ctx.memberId },
        };
        yield* db.teamMember.update({ where: membership, data: { disabled: true } });
        const disabled = yield* runZQL(postQueries.reference.fn({ args, ctx }));
        expect(disabled).toBeUndefined();

        yield* db.teamMember.update({ where: membership, data: { disabled: false } });
        yield* db.member.update({ where: { id: ctx.memberId }, data: { deactivated: true } });
        const deactivated = yield* runZQL(postQueries.reference.fn({ args, ctx }));
        expect(deactivated).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
