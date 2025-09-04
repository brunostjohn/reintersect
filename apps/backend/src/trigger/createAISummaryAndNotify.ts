/// THIS BACKGROUND TASK GENERATES INTERNAL SUMMARIES FOR POSTS
/// THESE WILL ONLY BE SHOWN TO THE USER FOR NOTIFICATIONS

import { getModel } from "@/ai";
import { dbUnextended as db } from "@/db";
import { env } from "@/env";
import { task, logger } from "@trigger.dev/sdk/v3";
import type { JSONContent } from "@tiptap/core";
import { generateText } from "ai";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
} from "./createAISummaryAndNotify.prompt";
import { convertToMarkdown } from "@/markdownConvert";
import { novu } from "@/novu";
import { getFile } from "@/fs";
import { posthog } from "@/posthog";
import { close } from "@sentry/node";
import { createNewCirclePostTopicKey, NEW_CIRCLE_POST_WORKFLOW_ID } from "@/notifications";

export interface AISummaryPayload {
  teamId: string;
  postId: string;
  userId: string;
  orgId: string;
}

export const createAISummaryAndNotifyTask = task<"create-ai-summary-and-notify", AISummaryPayload>({
  id: "create-ai-summary-and-notify",
  retry: {
    maxAttempts: 3,
  },
  init: async (payload, { ctx }) => {
    logger.log("Initializing task", { payload, ctx });
    await db.$connect();
  },
  cleanup: async (payload, { ctx }) => {
    logger.log("Cleaning up task", { payload, ctx });
    await db.$disconnect();
    await close(2000);
    await posthog.shutdown();
  },
  run: async ({ teamId, postId, userId, orgId }: AISummaryPayload, { ctx }) => {
    logger.log("Creating AI summary", { teamId, postId, userId, orgId, ctx });

    const post = await db.teamMessageBoardPost.findUnique({
      where: {
        id: postId,
        teamId,
      },
      include: {
        author: {
          include: {
            organization: true,
            user: true,
          },
        },
        team: true,
      },
    });

    if (!post) throw new Error("Post not found");

    const { content, title } = post;
    const contentMarkdown = convertToMarkdown(content as JSONContent, "posts");
    const titleMarkdown = convertToMarkdown(title as JSONContent, "title");

    logger.debug("Generated markdown", { contentMarkdown, titleMarkdown });

    const model = getModel(env.AI_SUMMARY_MODEL, {
      orgId,
      userId,
      teamId,
      properties: {
        action: "create_ai_summary",
      },
    });

    const { text: contentSummary } = await generateText({
      model,
      prompt: createAISummaryPrompt(contentMarkdown, titleMarkdown, {
        userName: `${post.author.user.firstName} ${post.author.user.lastName}`,
        teamName: post.team.name,
      }),
    });

    const { text: betterTitle } = await generateText({
      model,
      prompt: createAISummaryTitlePrompt(titleMarkdown, contentSummary),
    });

    logger.debug("Generated summary", { contentSummary, betterTitle });

    const summary = await db.teamMessageBoardPost.update({
      where: {
        id: postId,
        teamId,
      },
      data: {
        aiGeneratedSummary: contentSummary,
        aiGeneratedTitle: betterTitle,
      },
    });

    logger.log("Updated post with AI summary", { summary });

    await novu.trigger({
      to: {
        type: "Topic",
        topicKey: createNewCirclePostTopicKey(orgId, teamId),
      },
      payload: {
        tenantId: orgId,
        postId,
        teamId,
      },
      workflowId: NEW_CIRCLE_POST_WORKFLOW_ID,
      actor: {
        subscriberId: post.author.id,
        email: post.author.user.email,
        firstName: post.author.user.firstName ?? undefined,
        lastName: post.author.user.lastName ?? undefined,
        avatar: post.author.user.image ? getFile({ key: post.author.user.image }) : undefined,
      },
    });

    return {
      success: true,
    };
  },
});

export type AISummaryAndNotifyTask = typeof createAISummaryAndNotifyTask;
