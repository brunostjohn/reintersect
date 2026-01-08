import { createJob } from "./lib";
import { db } from "@/db";
import { z } from "zod";
import { log } from "@/log";
import { convertToMarkdown } from "@/markdownConvert";
import type { JSONContent } from "@tiptap/core";
import { getModel } from "@/ai";
import { generateText } from "ai";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
} from "./createAISummaryAndNotify.prompt";
import { createNotification } from "@/worker/notifications/lib";
import { getMeiliIndex } from "@/meilisearch";
import removeMarkdown from "remove-markdown";
import { getFile } from "@/fs";
import assert from "assert";
import { getResourceValue } from "@/utils";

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
    // Stupid Bandaid fix for data races
    // TODO: Remove this shit next
    await new Promise((resolve) => setTimeout(resolve, 1000));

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

    const model = getModel(getResourceValue("AI_SUMMARY_MODEL"), {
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

    log.debug({ contentSummary, betterTitle }, "Generated summary");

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

    await createNotification("new-circle-post", {
      payload: {
        postId,
      },
      actorId: post.author.id,
      idempotencyKey: postId,
    });

    assert(post.author.user.firstName, "Author first name is required");
    assert(post.author.user.lastName, "Author last name is required");
    assert(post.author.user.email, "Author email is required");

    const task = await getMeiliIndex("posts").addDocuments(
      [
        {
          id: postId,
          orgId,
          teamId,
          title: post.title,
          titleMarkdown: titleMarkdown,
          titleWithoutMarkdown: removeMarkdown(titleMarkdown),
          content: post.content,
          contentMarkdown: contentMarkdown,
          contentWithoutMarkdown: removeMarkdown(contentMarkdown),
          summary: contentSummary,
          summaryWithoutMarkdown: removeMarkdown(contentSummary),
          betterTitle: betterTitle,
          authorFirstName: post.author.user.firstName,
          authorLastName: post.author.user.lastName,
          authorEmail: post.author.user.email,
          authorAvatar: getFile({ key: post.author.user.image }),
          authorSubtitle: post.author.subtitle ?? undefined,
          createdAt: Math.floor(new Date(post.createdAt).getTime() / 1000),
          teamSlug: post.team.slug,
          teamEmoji: post.team.emoji,
          teamName: post.team.name,
        },
      ],
      {
        primaryKey: "id",
      }
    );

    log.debug(task, "Added documents to MeiliSearch");
  },
});
