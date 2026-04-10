import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService, S3Service } from "@reintersect/effect/services";
import { assert } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToText } from "@reintersect/tiptap/utils";
import { Config, Effect, Schema } from "effect";
import removeMarkdown from "remove-markdown";
import { generateText, getModel } from "@/ai";
import { Notifications } from "@/exports/services/notifications";
import { createJob } from "@/lib/jobs";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
} from "./createAISummaryAndNotify.prompt";

export const CreateAISummaryAndNotify = createJob({
  id: "create-ai-summary-and-notify",
  payload: Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    userId: Schema.String,
    orgId: Schema.String,
  }),
  run: Effect.fn("CreateAISummaryAndNotifyJob.run")(function* ({ teamId, postId, userId, orgId }) {
    const db = yield* PrismaService;
    const meilisearch = yield* MeilisearchService;
    const { getFile } = yield* S3Service;
    const notify = yield* Notifications;

    yield* Effect.annotateCurrentSpan({ teamId, postId, userId, orgId });

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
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

    yield* Effect.annotateCurrentSpan({ post });

    const { content, title } = post;
    const contentMarkdown = yield* convertToMarkdown("posts", content as JSONContent);
    const titleMarkdown = yield* convertToMarkdown("title", title as JSONContent);

    yield* Effect.annotateCurrentSpan({ contentMarkdown, titleMarkdown });
    yield* Effect.logTrace({ contentMarkdown, titleMarkdown }, "Generated markdown");

    const summaryModel = yield* Config.string("AI_SUMMARY_MODEL");
    const model = getModel(summaryModel, {
      orgId,
      userId,
      teamId,
      properties: {
        action: "create_ai_summary",
      },
    });

    yield* Effect.annotateCurrentSpan({ model });

    const { text: contentSummary } = yield* generateText({
      model,
      prompt: createAISummaryPrompt(contentMarkdown, titleMarkdown, {
        userName: `${post.author.user.firstName} ${post.author.user.lastName}`,
        teamName: post.team.name,
      }),
      experimental_telemetry: {
        isEnabled: true,
        functionId: "create-ai-summary-and-notify.content-summary",
        recordInputs: true,
        recordOutputs: true,
      },
    });

    yield* Effect.annotateCurrentSpan({ contentSummary });
    yield* Effect.logTrace({ contentSummary }, "Generated content summary");

    const { text: betterTitle } = yield* generateText({
      model,
      prompt: createAISummaryTitlePrompt(titleMarkdown, contentSummary),
      experimental_telemetry: {
        isEnabled: true,
        functionId: "create-ai-summary-and-notify.better-title",
        recordInputs: true,
        recordOutputs: true,
      },
    });

    yield* Effect.annotateCurrentSpan({ betterTitle });
    yield* Effect.logTrace({ betterTitle }, "Generated better title");

    const summary = yield* db.teamMessageBoardPost.update({
      where: { id: postId, teamId },
      data: { aiGeneratedSummary: contentSummary, aiGeneratedTitle: betterTitle },
    });

    yield* Effect.annotateCurrentSpan({ summary });
    yield* Effect.logTrace({ summary }, "Updated post with AI summary");

    yield* notify("new-circle-post", {
      payload: {
        postId,
      },
      actorId: post.author.id,
      idempotencyKey: postId,
    });

    yield* assert(post.author.user.firstName, "Author first name is required");
    yield* assert(post.author.user.lastName, "Author last name is required");
    yield* assert(post.author.user.email, "Author email is required");

    const task = yield* meilisearch.posts.addDocument({
      id: postId,
      orgId,
      teamId,
      title: post.title,
      titleMarkdown: titleMarkdown,
      titleWithoutMarkdown: yield* convertToText("title", title as JSONContent),
      content: post.content,
      contentMarkdown: contentMarkdown,
      contentWithoutMarkdown: yield* convertToText("posts", content as JSONContent),
      summary: contentSummary,
      summaryWithoutMarkdown: removeMarkdown(contentSummary),
      betterTitle: betterTitle,
      authorFirstName: post.author.user.firstName!,
      authorLastName: post.author.user.lastName!,
      authorEmail: post.author.user.email,
      authorAvatar: yield* getFile({ key: post.author.user.image }),
      authorSubtitle: post.author.subtitle ?? undefined,
      createdAt: Math.floor(new Date(post.createdAt).getTime() / 1000),
      teamSlug: post.team.slug,
      teamEmoji: post.team.emoji,
      teamName: post.team.name,
    });

    yield* Effect.logTrace(task, "Added documents to MeiliSearch");
    yield* Effect.annotateCurrentSpan({ task });
  }),
});
