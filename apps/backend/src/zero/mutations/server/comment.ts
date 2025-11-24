import { SessionContext, Schema } from "@/zero";
import { CreateCommentArgs, DeleteCommentArgs, createCommentClientMutators } from "../client";
import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectServerHelpers";
import { isCuid } from "@paralleldrive/cuid2";
import { posthog } from "@/posthog";
import { createNotification } from "@/worker/notifications/lib";
import { runJob } from "@/worker/jobs/lib";
import { getMeiliIndex } from "@/meilisearch";
import assert from "assert";

export const createCommentServerMutators = (session: SessionContext) => {
  const { comment, ...rest } = createCommentClientMutators(session);

  return {
    ...rest,
    comment: {
      ...comment,
      delete: async (tx: Transaction<Schema>, { id }: DeleteCommentArgs) => {
        await comment.delete(tx, { id });

        getMeiliIndex("comments").deleteDocument(id);
      },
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
          .one()
          .run();

        assert(post, "Post not found");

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

        await runJob("add-comment-to-meilisearch", {
          idempotencyKey: id,
          payload: {
            commentId: id,
          },
          attempts: 3,
          backoff: {
            type: "fixed",
            delay: 1000,
          },
        });
      },
    },
  } satisfies CustomMutatorDefs;
};
