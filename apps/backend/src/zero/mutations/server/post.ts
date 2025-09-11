import { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import { SessionContext, Schema } from "../..";
import { createId } from "@paralleldrive/cuid2";
import { createNewPostReplyTopicKey } from "@/notifications";
import { novu } from "@/novu";
import { posthog } from "@/posthog";
import { AISummaryAndNotifyTask } from "@/trigger";
import { tasks } from "@trigger.dev/sdk/v3";
import { CreatePostArgs, createPostClientMutators } from "../client";

export const createPostServerMutators = (session: SessionContext) => {
  const { post, ...rest } = createPostClientMutators(session);

  return {
    ...rest,
    post: {
      ...post,
      create: async (tx: Transaction<Schema>, { teamSlug, id, ...rest }: CreatePostArgs) => {
        await post.create(tx, { teamSlug, id, ...rest });

        const team = await tx.query.team
          .whereExists("members", (q) =>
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
          .one();

        if (!team) {
          throw new Error("Team not found");
        }

        const topicKey = createNewPostReplyTopicKey(session.orgId, team.id, id);
        await novu.topics.create(
          {
            key: topicKey,
          },
          topicKey
        );
        await novu.topics.subscriptions.create(
          {
            subscriberIds: [session.memberId],
          },
          topicKey,
          topicKey
        );

        await tx.mutate.teamMessageBoardPostSubscriber.insert({
          id: createId(),
          postId: id,
          memberId: session.memberId,
          receiveNotifications: true,
        });

        posthog.capture({
          distinctId: session.userId,
          event: "message_board_post_created",
          properties: {
            $set_once: { message_board_post_created: true },
          },
          groups: {
            company: session.orgId,
            team: teamSlug,
            postId: id,
          },
        });

        await tasks.trigger<AISummaryAndNotifyTask>(
          "create-ai-summary-and-notify",
          {
            teamId: team.id,
            postId: id,
            userId: session.userId,
            orgId: session.orgId,
          },
          { idempotencyKey: `create-ai-summary-and-notify::${team.id}::${id}` }
        );
      },
    },
  } satisfies CustomMutatorDefs;
};
