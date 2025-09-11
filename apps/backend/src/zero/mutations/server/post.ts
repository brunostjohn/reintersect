import { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import { SessionContext, Schema } from "../..";
import { createId } from "@paralleldrive/cuid2";
import { createNewPostReplyTopicKey } from "@/notifications";
import { novu } from "@/novu";
import { posthog } from "@/posthog";
import { AISummaryAndNotifyTask } from "@/trigger";
import { tasks } from "@trigger.dev/sdk/v3";
import { CreatePostArgs, createPostClientMutators } from "../client";
import slugify from "slugify";
import { convertToMarkdownConsistentWithBrowser } from "@/markdownConvert";
import removeMarkdown from "remove-markdown";
import { JSONContent } from "@tiptap/core";

export const createPostServerMutators = (session: SessionContext) => {
  const { post, ...rest } = createPostClientMutators(session);

  return {
    ...rest,
    post: {
      ...post,
      create: async (tx: Transaction<Schema>, { teamSlug, id, title, ...rest }: CreatePostArgs) => {
        const postTitle = slugify(
          removeMarkdown(convertToMarkdownConsistentWithBrowser(title as JSONContent, "title")),
          {
            lower: true,
            strict: true,
            trim: true,
          }
        );

        const isPostIdLengthValid = id.length - 9 === postTitle.length;

        const postIdLastEight = id.slice(-8);

        const isValidLastEight = postIdLastEight.match(/^[a-zA-Z0-9]+$/);

        if (!isPostIdLengthValid || !isValidLastEight) {
          console.log("Invalid post id", {
            isPostIdLengthValid,
            isValidLastEight,
            id,
            postTitle,
            postIdLastEight,
          });
          throw new Error("Invalid post id");
        }

        await post.create(tx, { teamSlug, id, title, ...rest });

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

        const teamMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", session.memberId)
          .one();

        if (!teamMember) {
          throw new Error("Team member not found");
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
          memberId: teamMember.id,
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
