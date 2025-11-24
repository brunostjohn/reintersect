import { Transaction, ReadonlyJSONValue } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";
import { SessionContext, Schema } from "../..";
import { Effect, Option } from "effect";
import { TransactionService } from "../txnService";

export interface CreatePostArgs {
  title: ReadonlyJSONValue;
  content: ReadonlyJSONValue;
  teamSlug: string;
  id: string;
}

export interface DeletePostArgs {
  postId: string;
  teamSlug: string;
}

export interface SubscribeCommentsArgs {
  postId: string;
  id: string;
  receiveNotifications: boolean;
}

export const createPostClientMutators = (session: SessionContext) =>
  ({
    post: {
      subscribeComments: Effect.fn("post.subscribeComments")(function* ({
        postId,
        id,
        receiveNotifications,
      }: SubscribeCommentsArgs) {
        const tx = yield* TransactionService;

        const subscriberMaybe = yield* tx.query.teamMessageBoardPostSubscriber
          .where("postId", "=", postId)
          .whereExists("teamMember", (q) =>
            q.whereExists("member", (q) =>
              q.where("userId", "=", session.userId).where("deactivated", "=", false)
            )
          )
          .one()
          .run()
          .pipe(Effect.map(Option.fromNullable));

        yield* Option.match(subscriberMaybe, {
          onSome: (subscriber) =>
            Effect.gen(function* () {
              if (subscriber.receiveNotifications == receiveNotifications)
                return Effect.succeed(true);

              yield* tx.mutate.teamMessageBoardPostSubscriber.update({
                id: subscriber.id,
                receiveNotifications,
              });
            }),
          onNone: () =>
            Effect.gen(function* () {
              const teamMember = yield* tx.query.teamMember
                .whereExists("member", (q) =>
                  q.where("userId", "=", session.userId).where("deactivated", "=", false)
                )
                .one()
                .run()
                .pipe(Effect.andThen(Option.fromNullable));

              yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
                id,
                postId,
                teamMemberId: teamMember.id,
                receiveNotifications,
              });
            }).pipe(Effect.withSpan("post.subscribeComments.onNone")),
        });
      }),
      create: async (tx: Transaction<Schema>, { title, content, teamSlug, id }: CreatePostArgs) => {
        const team = await tx.query.team
          .whereExists("teamMembers", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .whereExists("member", (q) =>
                q
                  .where("deactivated", "=", false)
                  .whereExists("user", (q) =>
                    q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                  )
              )
          )
          .where("slug", "=", teamSlug)
          .one()
          .run();

        if (!team) {
          throw new Error("Team not found");
        }

        await tx.mutate.teamMessageBoardPost.insert({
          id,
          title,
          content,
          teamId: team.id,
          authorId: session.memberId,
          createdAt: new Date().getTime(),
          updatedAt: new Date().getTime(),
        });
      },
      delete: async (tx: Transaction<Schema>, { postId, teamSlug }: DeletePostArgs) => {
        const team = await tx.query.team
          .whereExists("teamMembers", (q) =>
            q
              .where("memberId", "=", session.memberId)
              .where("disabled", "=", false)
              .whereExists("member", (q) =>
                q
                  .where("deactivated", "=", false)
                  .whereExists("user", (q) =>
                    q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                  )
              )
          )
          .where("slug", "=", teamSlug)
          .one()
          .run();

        if (!team) {
          throw new Error("Team not found");
        }

        const post = await tx.query.teamMessageBoardPost
          .where("id", "=", postId)
          .where("teamId", "=", team.id)
          .where("authorId", "=", session.memberId)
          .one()
          .run();

        if (!post) {
          throw new Error("Post not found or you don't have permission to delete it");
        }

        await tx.mutate.teamMessageBoardPost.delete({
          id: postId,
        });
      },
    },
  }) satisfies CustomMutatorDefs;
