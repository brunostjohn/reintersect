import { getModel } from "@/ai";
import { db, redis } from "@/db";
import { env } from "@/env";
import { task, logger } from "@trigger.dev/sdk/v3";
import { generateHTML } from "@tiptap/html";
import { getExtensionsWithPropSet } from "@reintersect/ui";
import type { JSONContent } from "@tiptap/core";
import TurndownService from "turndown";
import { generateText } from "ai";
import { createAISummaryPrompt } from "./createAISummary.prompt";

export interface AISummaryPayload {
  teamId: string;
  postId: string;
  userId: string;
  orgId: string;
}

const generatingKey = (teamId: string, postId: string) =>
  `reintersect::ai::summary::${teamId}::${postId}::generating`;

export const createAISummaryTask = task({
  id: "create-ai-summary",
  maxDuration: 1000,
  run: async ({ teamId, postId, userId, orgId }: AISummaryPayload, { ctx }) => {
    logger.log("Creating AI summary", { teamId, postId, userId, orgId, ctx });

    const generating = await redis.get(generatingKey(teamId, postId));
    if (generating) throw new Error("AI summary is already generating");

    await redis.set(generatingKey(teamId, postId), "true", "EX", 60 * 60 * 24);

    const { result: post } = await db.teamMessageBoardPost.findUnique({
      where: {
        id: postId,
        teamId,
      },
    });

    if (!post) throw new Error("Post not found");

    const { content } = post;
    const html = generateHTML(
      content as JSONContent,
      getExtensionsWithPropSet({
        editable: false,
        autofocus: false,
        smallerHeadings: true,
        disableDragHandle: true,
        disableDefaultExtensions: false,
      })
    );

    logger.debug("Generated HTML", { html });

    const turndown = new TurndownService();
    const markdown = turndown.turndown(html);

    logger.debug("Generated markdown", { markdown });

    const model = getModel(env.AI_SUMMARY_MODEL, {
      orgId,
      userId,
      teamId,
      properties: {
        action: "create_ai_summary",
      },
    });

    const { text } = await generateText({
      model,
      prompt: createAISummaryPrompt(markdown),
    });

    logger.debug("Generated summary", { text });

    const { result: summary } = await db.teamMessageBoardPost.update({
      where: {
        id: postId,
        teamId,
      },
      data: {
        aiGeneratedSummary: text,
      },
    });

    logger.log("Updated post with AI summary", { summary });

    return {
      success: true,
    };
  },
  onFailure: async ({ teamId, postId }) => {
    await redis.del(generatingKey(teamId, postId));
  },
});
