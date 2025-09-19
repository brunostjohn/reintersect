import { db } from "@/db";
import { z } from "zod";
import { log } from "@/log";
import { convertToMarkdown } from "@/markdownConvert";
import type { JSONContent } from "@tiptap/core";
import { getModel } from "@/ai";
import { Resource } from "sst";
import { generateText } from "ai";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
} from "./createAISummaryAndNotify.prompt";
import { novu } from "@/novu";
import { createNewCirclePostTopicKey, NEW_CIRCLE_POST_WORKFLOW_ID } from "@/notifications";
import { getFile } from "@/fs";
import { createJob } from "./job";

export const createAISummaryAndNotifyJob = createJob({
  id: "create-ai-summary-and-notify",
  payload: z.object({
    teamId: z.string(),
    postId: z.string(),
    userId: z.string(),
    orgId: z.string(),
  }),
  run: async ({ teamId, postId, userId, orgId }) => {
    log.info({ teamId, postId, userId, orgId }, "Creating AI summary");

    const { result: post } = await db.teamMessageBoardPost.findUnique({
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

    log.debug({ contentMarkdown, titleMarkdown }, "Generated markdown");

    const model = getModel(Resource.AI_SUMMARY_MODEL.value, {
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

    log.debug("Generated summary", { contentSummary, betterTitle });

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

    log.info({ summary }, "Updated post with AI summary");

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
        avatar: getFile({ key: post.author.user.image }),
      },
    });
  },
});
