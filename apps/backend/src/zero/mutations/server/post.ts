import { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import { SessionContext, Schema } from "../..";
import { createId } from "@paralleldrive/cuid2";
import { createNewPostReplyTopicKey } from "@/notifications";
import { novu } from "@/novu";
import { posthog } from "@/posthog";
import { CreatePostArgs, DeletePostArgs, createPostClientMutators } from "../client";
import slugify from "slugify";
import { convertToMarkdownConsistentWithBrowser } from "@/markdownConvert";
import removeMarkdown from "remove-markdown";
import { JSONContent } from "@tiptap/core";
import { runJob } from "@/worker/jobs";
import { log } from "@/log";
import { captureException } from "@sentry/sveltekit";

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
          log.error("Team not found", { teamSlug, id, title, ...rest });
          throw new Error("Team not found");
        }

        const teamMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", session.memberId)
          .one();

        if (!teamMember) {
          log.error("Team member not found", { teamId: team.id, memberId: session.memberId });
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

        await runJob("create-ai-summary-and-notify", {
          idempotencyKey: id,
          payload: {
            teamId: team.id,
            postId: id,
            userId: session.userId,
            orgId: session.orgId,
          },
        });
      },
      delete: async (tx: Transaction<Schema>, { postId, teamSlug }: DeletePostArgs) => {
        await post.delete(tx, { postId, teamSlug });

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

        try {
          const topicKey = createNewPostReplyTopicKey(session.orgId, team.id, postId);
          await novu.topics.delete(topicKey, topicKey);
        } catch (error) {
          captureException(error);
          log.warn({ error }, "Error deleting topic, could be that post doesn't have one");
        }

        posthog.capture({
          distinctId: session.userId,
          event: "message_board_post_deleted",
          groups: {
            company: session.orgId,
            team: teamSlug,
            postId,
          },
        });
      },
    },
  } satisfies CustomMutatorDefs;
};
