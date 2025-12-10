import { SessionContext, Schema } from "@/zero";
import { ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";
import { createId } from "@paralleldrive/cuid2";

export interface CreateCommentArgs {
  content: ReadonlyJSONValue;
  postId: string;
  id: string;
  repliesToId?: string;
}

export interface DeleteCommentArgs {
  id: string;
}

export const createCommentClientMutators = (session: SessionContext) =>
  ({
    comment: {
      create: async (
        tx: Transaction<Schema>,
        { content, postId, id, repliesToId }: CreateCommentArgs
      ) => {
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
          .one()
          .run();

        if (!team) {
          throw new Error("Team not found");
        }

        await tx.mutate.teamMessageBoardPostComment.insert({
          id,
          content,
          postId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          authorId: session.memberId,
          repliesToId,
        });

        const teamMember = await tx.query.teamMember
          .where("memberId", "=", session.memberId)
          .where("teamId", "=", team.id)
          .one()
          .run();
        if (!teamMember) {
          throw new Error("Team member not found");
        }

        if (repliesToId) {
          const subscriber = await tx.query.teamMessageBoardPostCommentThreadSubscriber
            .where("commentId", "=", repliesToId)
            .whereExists("teamMember", (q) => q.where("memberId", "=", session.memberId))
            .one()
            .run();

          if (!subscriber) {
            await tx.mutate.teamMessageBoardPostCommentThreadSubscriber.insert({
              id: createId(),
              commentId: repliesToId,
              teamMemberId: teamMember.id,
              receiveNotifications: true,
            });
          }
        }

        const subscriber = await tx.query.teamMessageBoardPostSubscriber
          .where("postId", "=", postId)
          .whereExists("teamMember", (q) => q.where("memberId", "=", session.memberId))
          .one()
          .run();

        if (subscriber) return;

        await tx.mutate.teamMessageBoardPostSubscriber.insert({
          id: createId(),
          postId,
          teamMemberId: teamMember.id,
          receiveNotifications: true,
        });
      },
      delete: async (tx: Transaction<Schema>, { id }: DeleteCommentArgs) => {
        const comment = await tx.query.teamMessageBoardPostComment
          .where("id", "=", id)
          .whereExists("post", (q) =>
            q.whereExists("team", (q) =>
              q.whereExists("teamMembers", (q) =>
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
            )
          )
          .one()
          .run();

        if (!comment) {
          throw new Error("Comment not found");
        }

        await tx.mutate.teamMessageBoardPostComment.delete({
          id,
        });
      },
    },
  }) satisfies CustomMutatorDefs;
