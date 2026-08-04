import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { convertToMarkdown } from "@reintersect/tiptap/utils";
import { Effect, Schema } from "effect";
import { Notifications } from "#exports/services/notifications";
import { summarizePost } from "#jobs/createAISummaryAndNotify.utils";
import { createJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";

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
    const notify = yield* Notifications;
    const searchSync = yield* SearchSyncScheduler;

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

    const { content, title } = post;
    const contentMarkdown = yield* convertToMarkdown("posts", content as JSONContent);
    const titleMarkdown = yield* convertToMarkdown("title", title as JSONContent);

    yield* Effect.annotateCurrentSpan({
      contentLength: contentMarkdown.length,
      titleLength: titleMarkdown.length,
    });

    const { contentSummary, betterTitle } = yield* summarizePost({
      orgId,
      userId,
      teamId,
      post,
      titleMarkdown,
      contentMarkdown,
    });

    const summary = yield* db.teamMessageBoardPost.update({
      where: { id: postId, teamId },
      data: { aiGeneratedSummary: contentSummary, aiGeneratedTitle: betterTitle },
    });

    yield* Effect.annotateCurrentSpan({
      generatedSummaryLength: summary.aiGeneratedSummary?.length ?? 0,
      generatedTitleLength: summary.aiGeneratedTitle?.length ?? 0,
      summaryPostId: summary.id,
    });

    yield* searchSync.schedulePostSync(postId);

    yield* notify("new-circle-post", {
      payload: {
        postId,
      },
      actorId: post.author.id,
      idempotencyKey: postId,
    });
  }),
});
