/// THIS BACKGROUND TASK GENERATES INTERNAL SUMMARIES FOR POSTS
/// THESE WILL ONLY BE SHOWN TO THE USER FOR NOTIFICATIONS

import { getModel } from "@/ai";
import { db } from "@/db";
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

export interface AISummaryPayload {
  teamId: string;
  postId: string;
  userId: string;
  orgId: string;
}

export const createAISummaryAndNotifyTask = task({
  id: "create-ai-summary-and-notify",
  run: async ({ teamId, postId, userId, orgId }: AISummaryPayload, { ctx }) => {
    logger.log("Creating AI summary", { teamId, postId, userId, orgId, ctx });

    const { result: post } = await db.teamMessageBoardPost.findUnique({
      where: {
        id: postId,
        teamId,
      },
      include: {
        author: {
          include: {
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

    const { result: summary } = await db.teamMessageBoardPost.update({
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
        topicKey: `org::${orgId}::circle::${teamId}`,
      },
      payload: {
        tenantId: orgId,
        postId,
        teamId,
      },
      workflowId: "new-circle-post",
    });

    return {
      success: true,
    };
  },
});

export type AISummaryAndNotifyTask = typeof createAISummaryAndNotifyTask;
