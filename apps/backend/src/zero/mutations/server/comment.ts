import { SessionContext, Schema } from "@/zero";
import { CreateCommentArgs, createCommentClientMutators } from "../client";
import { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import { isCuid } from "@paralleldrive/cuid2";
import { posthog } from "@/posthog";
import { createNotification } from "@/worker/notifications/lib";

export const createCommentServerMutators = (session: SessionContext) => {
  const { comment, ...rest } = createCommentClientMutators(session);

  return {
    ...rest,
    comment: {
      ...comment,
      create: async (tx: Transaction<Schema>, { id, postId, ...rest }: CreateCommentArgs) => {
        if (!isCuid(id)) {
          throw new Error("Invalid comment id");
        }
        await comment.create(tx, { id, postId, ...rest });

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
          .related("team")
          .one();

        if (!post) {
          throw new Error("Post not found");
        }

        posthog.capture({
          distinctId: session.userId,
          event: "message_board_post_comment_created",
          groups: {
            company: session.orgId,
            team: post.team!.slug,
            postId: postId,
            commentId: id,
          },
        });

        await createNotification("new-post-reply", {
          payload: {
            replyId: id,
          },
          idempotencyKey: id,
          actorId: session.memberId,
        });
      },
    },
  } satisfies CustomMutatorDefs;
};
