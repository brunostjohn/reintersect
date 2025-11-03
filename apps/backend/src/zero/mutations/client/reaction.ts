import { SessionContext } from "@/zero";
import { Transaction } from "@rocicorp/zero";
import { Schema } from "@/zeroSchema";

export interface CreatePostReactionArgs {
  emoji: string;
  postId: string;
  id: string;
}

export interface DeletePostReactionArgs {
  emoji: string;
  postId: string;
}

export interface CreateCommentReactionArgs {
  emoji: string;
  commentId: string;
  id: string;
}

export interface DeleteCommentReactionArgs {
  emoji: string;
  commentId: string;
}

export interface CreateMessageReactionArgs {
  emoji: string;
  messageId: string;
  id: string;
}

export interface DeleteMessageReactionArgs {
  emoji: string;
  messageId: string;
}

export const createReactionClientMutators = (session: SessionContext) => ({
  postReaction: {
    create: async (tx: Transaction<Schema>, { emoji, postId, id }: CreatePostReactionArgs) => {
      const post = await tx.query.teamMessageBoardPost
        .where("id", "=", postId)
        .whereExists("team", (q) =>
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
        .one()
        .run();

      if (!post) {
        throw new Error("Post not found");
      }

      const reaction = await tx.query.teamMessageBoardPostReaction
        .where("postId", "=", postId)
        .where("emoji", "=", emoji)
        .whereExists("createdByTeamMember", (q) => q.where("memberId", "=", session.memberId))
        .one()
        .run();

      if (reaction) {
        throw new Error("Reaction already exists");
      }

      const teamMember = await tx.query.teamMember
        .where("memberId", "=", session.memberId)
        .where("teamId", "=", post.teamId)
        .one()
        .run();

      if (!teamMember) {
        throw new Error("Team member not found");
      }

      await tx.mutate.teamMessageBoardPostReaction.insert({
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdByTeamMemberId: teamMember.id,
        postId,
        emoji,
      });
    },
    delete: async (tx: Transaction<Schema>, { emoji, postId }: DeletePostReactionArgs) => {
      const reaction = await tx.query.teamMessageBoardPostReaction
        .where("postId", "=", postId)
        .where("emoji", "=", emoji)
        .whereExists("createdByTeamMember", (q) => q.where("memberId", "=", session.memberId))
        .related("createdByTeamMember", (q) => q.related("member").one())
        .one()
        .run();

      if (!reaction) {
        throw new Error("Reaction not found");
      }

      if (reaction.createdByTeamMember?.memberId !== session.memberId) {
        throw new Error("You are not allowed to delete this reaction");
      }

      await tx.mutate.teamMessageBoardPostReaction.delete({
        id: reaction.id,
      });
    },
  },
  commentReaction: {
    create: async (
      tx: Transaction<Schema>,
      { emoji, commentId, id }: CreateCommentReactionArgs
    ) => {
      const comment = await tx.query.teamMessageBoardPostComment
        .where("id", "=", commentId)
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
        .related("post")
        .one()
        .run();

      if (!comment) {
        throw new Error("Comment not found");
      }

      const reaction = await tx.query.teamMessageBoardPostCommentReaction
        .where("commentId", "=", commentId)
        .where("emoji", "=", emoji)
        .whereExists("createdByTeamMember", (q) => q.where("memberId", "=", session.memberId))
        .related("createdByTeamMember", (q) => q.related("member").one())
        .one()
        .run();

      if (reaction) {
        throw new Error("Reaction already exists");
      }

      if (!comment.post) {
        throw new Error("Post not found");
      }

      const teamMember = await tx.query.teamMember
        .where("memberId", "=", session.memberId)
        .where("teamId", "=", comment.post.teamId)
        .one()
        .run();

      if (!teamMember) {
        throw new Error("Team member not found");
      }

      await tx.mutate.teamMessageBoardPostCommentReaction.insert({
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdByTeamMemberId: teamMember.id,
        commentId,
        emoji,
      });
    },
    delete: async (tx: Transaction<Schema>, { emoji, commentId }: DeleteCommentReactionArgs) => {
      const comment = await tx.query.teamMessageBoardPostComment
        .where("id", "=", commentId)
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
        .related("post")
        .one()
        .run();

      if (!comment) {
        throw new Error("Comment not found");
      }

      if (!comment.post) {
        throw new Error("Post not found");
      }

      const teamMember = await tx.query.teamMember
        .where("memberId", "=", session.memberId)
        .where("teamId", "=", comment.post.teamId)
        .one()
        .run();

      if (!teamMember) {
        throw new Error("Team member not found");
      }

      const reaction = await tx.query.teamMessageBoardPostCommentReaction
        .where("commentId", "=", commentId)
        .where("emoji", "=", emoji)
        .whereExists("createdByTeamMember", (q) => q.where("memberId", "=", session.memberId))
        .related("createdByTeamMember", (q) => q.related("member").one())
        .one()
        .run();

      if (!reaction) {
        throw new Error("Reaction not found");
      }

      await tx.mutate.teamMessageBoardPostCommentReaction.delete({
        id: reaction.id,
      });
    },
  },
  messageReaction: {
    create: async (
      tx: Transaction<Schema>,
      { emoji, messageId, id }: CreateMessageReactionArgs
    ) => {
      const message = await tx.query.memberChatMessage
        .where("id", "=", messageId)
        .where(({ or, exists }) =>
          or(
            exists("fromMember", (q) =>
              q
                .where("id", "=", session.memberId)
                .where("deactivated", "=", false)
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                )
            ),
            exists("toMember", (q) =>
              q
                .where("id", "=", session.memberId)
                .where("deactivated", "=", false)
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                )
            )
          )
        )
        .one()
        .run();

      if (!message) {
        throw new Error("Message not found");
      }

      const reaction = await tx.query.memberChatMessageReaction
        .where("messageId", "=", messageId)
        .where("emoji", "=", emoji)
        .where("memberId", "=", session.memberId)
        .one()
        .run();

      if (reaction) {
        throw new Error("Reaction already exists");
      }

      await tx.mutate.memberChatMessageReaction.insert({
        id,
        memberId: session.memberId,
        messageId,
        emoji,
      });
    },
    delete: async (tx: Transaction<Schema>, { emoji, messageId }: DeleteMessageReactionArgs) => {
      const message = await tx.query.memberChatMessage
        .where("id", "=", messageId)
        .where(({ or, exists }) =>
          or(
            exists("fromMember", (q) =>
              q
                .where("id", "=", session.memberId)
                .where("deactivated", "=", false)
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                )
            ),
            exists("toMember", (q) =>
              q
                .where("id", "=", session.memberId)
                .where("deactivated", "=", false)
                .whereExists("user", (q) =>
                  q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                )
            )
          )
        )
        .one()
        .run();

      if (!message) {
        throw new Error("Message not found");
      }

      const reaction = await tx.query.memberChatMessageReaction
        .where("messageId", "=", messageId)
        .where("emoji", "=", emoji)
        .where("memberId", "=", session.memberId)
        .one()
        .run();

      if (!reaction) {
        throw new Error("Reaction already exists");
      }

      await tx.mutate.memberChatMessageReaction.delete({
        id: reaction.id,
      });
    },
  },
});
