import {
  and,
  count,
  desc,
  eq,
  Member,
  ne,
  sql,
  Team,
  TeamMessageBoardPostComment,
  User,
} from "@reintersect/database/drizzle";
import { Drizzle } from "@reintersect/effect";
import { GenericError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { Array, Duration, Effect, Option, pipe, Schema } from "effect";
import { DbError, UnauthorizedError } from "@/errors";
import { CurrentOrgAndMember } from "@/middleware";
import { PostRPC } from "@/rpc";
import { HighCommentersSchema } from "@/schema";

export const PostRPCLive = PostRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing PostRPC");

    return {
      GetHighCommenters: Effect.fn("posts.getHighCommenters")(function* ({ postId }) {
        const db = yield* Drizzle;
        const { org, member } = yield* CurrentOrgAndMember;
        const redis = yield* RedisClientService;

        const cachedHighCommenters = yield* redis
          .get(`reintersect::posts::high-commenters::${postId}`)
          .pipe(
            Effect.map(Option.fromNullable),
            Effect.mapError(() => new DbError({ message: "Failed to get cached high commenters" })),
          );

        if (Option.isSome(cachedHighCommenters)) {
          return yield* Schema.decodeUnknown(HighCommentersSchema)(
            JSON.parse(cachedHighCommenters.value),
          ).pipe(
            Effect.mapError(
              () => new GenericError({ message: "Failed to decode high commenters" }),
            ),
            Effect.tapError(() =>
              Effect.logError("Failed to decode high commenters", {
                cachedHighCommenters: cachedHighCommenters.value,
              }),
            ),
          );
        }

        const postPrepared = yield* Effect.cached(
          Effect.succeed(
            db.query.TeamMessageBoardPost.findFirst({
              where: {
                id: sql.placeholder("postId"),
                team: {
                  orgId: sql.placeholder("orgId"),
                },
              },
            }),
          ),
        ).pipe(Effect.flatten);

        // validate that the user is allowed to view the post
        const post = yield* postPrepared
          .execute({
            postId,
            orgId: org.id,
          })
          .pipe(
            Effect.mapError(() => new DbError({ message: "Failed to get post" })),
            Effect.andThen(Option.fromNullable),
            Effect.catchTags({
              NoSuchElementException: () =>
                Effect.fail(new UnauthorizedError({ message: "Post not found" })),
            }),
          );

        const teamMemberPrepared = yield* Effect.cached(
          Effect.succeed(
            db.query.TeamMember.findFirst({
              where: {
                memberId: sql.placeholder("memberId"),
                teamId: sql.placeholder("teamId"),
                team: {
                  orgId: sql.placeholder("orgId"),
                },
              },
            }),
          ),
        ).pipe(Effect.flatten);

        const teamMember = yield* teamMemberPrepared
          .execute({
            memberId: member.id,
            teamId: post.teamId,
            orgId: org.id,
          })
          .pipe(
            Effect.mapError(() => new DbError({ message: "Failed to get team member" })),
            Effect.andThen(Option.fromNullable),
            Effect.catchTags({
              NoSuchElementException: () =>
                Effect.fail(new UnauthorizedError({ message: "Team member not found" })),
            }),
          );

        const memberPrepared = yield* Effect.cached(
          Effect.succeed(
            db.query.Member.findFirst({
              where: {
                id: sql.placeholder("memberId"),
                deactivated: false,
              },
            }),
          ),
        ).pipe(Effect.flatten);

        yield* memberPrepared
          .execute({
            memberId: teamMember.memberId,
          })
          .pipe(
            Effect.mapError(() => new DbError({ message: "Failed to get member" })),
            Effect.andThen(Option.fromNullable),
            Effect.catchTags({
              NoSuchElementException: () =>
                Effect.fail(new UnauthorizedError({ message: "Member not found" })),
            }),
          );

        const highCommentersPrepared = yield* Effect.cached(
          Effect.succeed(
            db
              .select({
                count: count(TeamMessageBoardPostComment.authorId),
                authorId: TeamMessageBoardPostComment.authorId,
                firstName: User.firstName,
                lastName: User.lastName,
                image: User.image,
              })
              .from(TeamMessageBoardPostComment)
              .innerJoin(Member, eq(Member.id, TeamMessageBoardPostComment.authorId))
              .innerJoin(User, eq(User.id, Member.userId))
              .innerJoin(Team, eq(Team.id, post.teamId))
              .where(
                and(
                  eq(TeamMessageBoardPostComment.postId, sql.placeholder("postId")),
                  ne(User.firstName, "null"),
                  ne(User.lastName, "null"),
                  ne(Member.deactivated, true),
                  eq(Team.orgId, sql.placeholder("orgId")),
                ),
              )
              .groupBy(
                TeamMessageBoardPostComment.authorId,
                User.firstName,
                User.lastName,
                User.image,
              )
              .orderBy(desc(count(TeamMessageBoardPostComment.authorId)))
              .limit(3),
          ),
        ).pipe(Effect.flatten);

        const highCommenters = yield* highCommentersPrepared
          .execute({
            postId,
            orgId: org.id,
          })
          .pipe(
            Effect.onError((e) => Effect.logError("Failed to get high commenters", e)),
            Effect.mapError(() => new DbError({ message: "Failed to get high commenters" })),
            Effect.andThen(Array.filter(({ firstName, lastName }) => !!firstName && !!lastName)),
          );

        yield* redis
          .set(`reintersect::posts::high-commenters::${postId}`, JSON.stringify(highCommenters), {
            expire: Duration.days(1),
          })
          .pipe(
            Effect.mapError(() => new DbError({ message: "Failed to set cached high commenters" })),
          );

        return pipe(
          highCommenters,
          Array.map(({ count, authorId, firstName, lastName, image }) => ({
            count,
            authorId,
            firstName: firstName!,
            lastName: lastName!,
            image: image ?? undefined,
          })),
        );
      }),
    };
  }),
);
