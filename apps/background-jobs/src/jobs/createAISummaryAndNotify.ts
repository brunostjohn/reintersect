import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { actorIdentity } from "@reintersect/effect/utils";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Effect, Schema } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { Notifications } from "#exports/services/notifications";
import { summarizePost } from "#jobs/createAISummaryAndNotify.utils";
import { schedulePostMentionNotifications } from "#jobs/mentionNotificationScheduling";
import { createJob } from "#lib/jobs/index";
import { memoryEnabled } from "#memory/flag";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

export const CreateAISummaryAndNotify = createJob({
  id: "create-ai-summary-and-notify",
  payload: Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    userId: Schema.String,
    orgId: Schema.String,
    mentionedMemberIds: Schema.Array(Schema.String),
  }),
  run: Effect.fn("CreateAISummaryAndNotifyJob.run")(function* ({
    mentionedMemberIds,
    orgId,
    postId,
    teamId,
    userId,
  }) {
    const db = yield* PrismaService;
    const notify = yield* Notifications;
    const memoryScheduling = yield* MemoryScheduling;
    const searchSync = yield* SearchSyncScheduler;

    yield* Effect.annotateCurrentSpan({ teamId, postId, userId, orgId });

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: {
        id: postId,
        teamId,
      },
      include: {
        author: { select: ACTOR_IDENTITY_SELECT },
        team: true,
      },
    });

    if (post.appStreamId !== null) {
      return yield* Effect.logInfo("Skipped the AI summary for an app conversation", {
        appStreamId: post.appStreamId,
        postId,
      });
    }

    const excludedMemberIds = yield* schedulePostMentionNotifications({
      actorId: post.author.id,
      mentionedMemberIds,
      postId,
    });

    const { content, title } = post;
    const contentMarkdown = yield* convertToMarkdown("posts", content);
    const titleMarkdown = yield* convertToMarkdown("title", title);

    yield* Effect.annotateCurrentSpan({
      contentLength: contentMarkdown.length,
      titleLength: titleMarkdown.length,
    });

    const { contentSummary, betterTitle } = yield* summarizePost({
      orgId,
      userId,
      teamId,
      postId,
      authorName: actorIdentity(post.author).name,
      teamName: post.team.name,
      titleMarkdown,
      contentMarkdown,
    }).pipe(withDiscordContentPrivacy([postId]));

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

    const memoryOn = yield* memoryEnabled({ organizationId: orgId, userId });

    yield* memoryScheduling.schedulePostExtraction({ postId }).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to schedule circle memory extraction", { cause, postId }),
      ),
      Effect.when(() => memoryOn),
    );

    yield* notify("new-circle-post", {
      payload: {
        excludedMemberIds,
        postId,
      },
      actorId: post.author.id,
      idempotencyKey: postId,
    });
  }),
});
