import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectServerHelpers";
import { SessionContext, Schema } from "../..";
import { createId, isCuid } from "@paralleldrive/cuid2";
import { posthog } from "@/posthog";
import {
  CreatePostArgs,
  DeletePostArgs,
  SubscribeCommentsArgs,
  createPostClientMutators,
} from "../client";
import slugify from "slugify";
import { convertToMarkdownConsistentWithBrowser } from "@/markdownConvert";
import removeMarkdown from "remove-markdown";
import { JSONContent } from "@tiptap/core";
import { runJob } from "@/worker/jobs/lib";
import { log } from "@/log";
import { getMeiliIndex } from "@/meilisearch";
import { Effect } from "effect";

export const createPostServerMutators = (session: SessionContext) => {
  const { post, ...rest } = createPostClientMutators(session);

  return {
    ...rest,
    post: {
      ...post,
      subscribeComments: Effect.fn("post.subscribeComments")(function* ({
        id,
        ...rest
      }: SubscribeCommentsArgs) {
        const isIdValid = Effect.sync(() => isCuid(id));

        if (!isIdValid) {
          return Effect.fail(new Error("Invalid post id"));
        }

        yield* post.subscribeComments({ ...rest, id });
      }),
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
          log.error({ teamSlug, id, title, ...rest }, "Team not found");
          throw new Error("Team not found");
        }

        const teamMember = await tx.query.teamMember
          .where("teamId", "=", team.id)
          .where("memberId", "=", session.memberId)
          .one()
          .run();

        if (!teamMember) {
          log.error({ teamId: team.id, memberId: session.memberId }, "Team member not found");
          throw new Error("Team member not found");
        }

        await tx.mutate.teamMessageBoardPostSubscriber.insert({
          id: createId(),
          postId: id,
          teamMemberId: teamMember.id,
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

        const task = await getMeiliIndex("posts").deleteDocument(postId);

        log.debug(task, "Deleted post from MeiliSearch");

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
