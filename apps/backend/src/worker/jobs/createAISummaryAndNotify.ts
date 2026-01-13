import { createJob } from "@/worker/lib/jobs";
import { Effect, Redacted, Schema } from "effect";
import { PrismaService } from "@reintersect/database";
import { convertToMarkdown, convertToText } from "@/postUtils";
import { JSONContent } from "@tiptap/core";
import { generateText, getModel } from "@/ai";
import { Resource } from "@/resource";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
} from "./createAISummaryAndNotify.prompt";
import { assert } from "@/effectUtils";
import { MeilisearchService, Notifications, S3Service } from "@/services";
import removeMarkdown from "remove-markdown";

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
    const resource = yield* Resource;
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

    const summaryModel = yield* resource.get("AI_SUMMARY_MODEL");
    const model = getModel(Redacted.value(summaryModel).value, {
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
    });

    yield* Effect.annotateCurrentSpan({ contentSummary });
    yield* Effect.logTrace({ contentSummary }, "Generated content summary");

    const { text: betterTitle } = yield* generateText({
      model,
      prompt: createAISummaryTitlePrompt(titleMarkdown, contentSummary),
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
